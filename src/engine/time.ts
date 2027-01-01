import type { EventBus } from "./events.ts";
import type { Registry } from "./registry.ts";
import type { Rng } from "./rng.ts";
import { DAY_MINUTES, HOUR_MINUTES, MONTH_MINUTES, WEEK_MINUTES, YEAR_MINUTES } from "./rules.ts";
import type { GameEvents, Season, TimeState, WeatherDef, WeekdayFormat } from "./types.ts";

const WEEKDAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAYS_SHORT = ["Mon.", "Tue.", "Wed.", "Thu.", "Fri.", "Sat.", "Sun."];
const WEEKDAYS_JP = ["月", "火", "水", "木", "金", "土", "日"];

/** Chinese calendar seasonal mapping: Months 1-3 Spring, 4-6 Summer, 7-9 Autumn, 10-12 Winter. */
export function seasonFromMonth(month1To12: number): Season {
  if (month1To12 >= 1 && month1To12 <= 3) return "spring";
  if (month1To12 >= 4 && month1To12 <= 6) return "summer";
  if (month1To12 >= 7 && month1To12 <= 9) return "autumn";
  return "winter";
}

export function decomposeMinutes(totalMinutes: number): Omit<TimeState, "weatherId" | "weatherRemainingMinutes"> {
  const m = Math.max(0, Math.floor(totalMinutes));
  const year = Math.floor(m / YEAR_MINUTES) + 1;
  const totalMonths = Math.floor(m / MONTH_MINUTES);
  const totalDays = Math.floor(m / DAY_MINUTES);
  const totalHours = Math.floor(m / HOUR_MINUTES);

  const month = (totalMonths % 12) + 1;
  const day = (totalDays % 30) + 1;
  const hour = totalHours % 24;
  const minute = m % 60;
  const dayOfWeek = totalDays % 7;
  const season = seasonFromMonth(month);
  const lunarPhase = Math.floor((totalDays % 62.64) / 7.83) % 8;
  const isDay = hour > 5 && hour < 22;

  return {
    totalMinutes: m,
    minute,
    hour,
    day,
    month,
    year,
    dayOfWeek,
    season,
    lunarPhase,
    isDay,
  };
}

export function formatWeekday(dayOfWeek: number, format: WeekdayFormat): string {
  const idx = ((dayOfWeek % 7) + 7) % 7;
  if (format === "long") return WEEKDAYS_LONG[idx]!;
  if (format === "jp") return WEEKDAYS_JP[idx]!;
  return WEEKDAYS_SHORT[idx]!;
}

/** Formats calendar time in crisp 5-minute display increments (:00, :05, :10, ...) without changing simulation pacing. */
export function formatCalendarTime(time: TimeState): string {
  const m5 = Math.floor(time.minute / 5) * 5;
  const mm = m5 < 10 ? `0${m5}` : `${m5}`;
  return `${time.year}/${time.month}/${time.day} ${time.hour}:${mm}`;
}

/**
 * Manages calendar progression, day/week boundary notifications, and weather transitions.
 */
export class TimeSystem {
  readonly state: TimeState;
  private lastAbsoluteDay: number;
  private lastAbsoluteWeek: number;

  constructor(
    private readonly weatherRegistry: Registry<WeatherDef>,
    private readonly events: EventBus<GameEvents>,
    private readonly rng: Rng,
    startMinutes: number,
    startWeatherId: string,
  ) {
    const parts = decomposeMinutes(startMinutes);
    this.state = {
      ...parts,
      weatherId: startWeatherId,
      weatherRemainingMinutes: 600,
    };
    this.lastAbsoluteDay = Math.floor(parts.totalMinutes / DAY_MINUTES);
    this.lastAbsoluteWeek = Math.floor(parts.totalMinutes / WEEK_MINUTES);
  }

  load(totalMinutes: number, weatherId: string, weatherRemainingMinutes: number): void {
    const parts = decomposeMinutes(totalMinutes);
    Object.assign(this.state, parts);
    this.state.weatherId = this.weatherRegistry.has(weatherId) ? weatherId : this.state.weatherId;
    this.state.weatherRemainingMinutes = Math.max(0, weatherRemainingMinutes);
    this.lastAbsoluteDay = Math.floor(this.state.totalMinutes / DAY_MINUTES);
    this.lastAbsoluteWeek = Math.floor(this.state.totalMinutes / WEEK_MINUTES);
  }

  getCurrentWeather(): WeatherDef | undefined {
    return this.weatherRegistry.get(this.state.weatherId);
  }

  advance(minutes: number): void {
    if (minutes <= 0) return;
    const nextTotal = this.state.totalMinutes + minutes;
    const parts = decomposeMinutes(nextTotal);
    Object.assign(this.state, parts);

    const absDay = Math.floor(nextTotal / DAY_MINUTES);
    if (absDay !== this.lastAbsoluteDay) {
      this.lastAbsoluteDay = absDay;
      this.events.emit("dayPassed", { day: absDay, season: this.state.season });
    }

    const absWeek = Math.floor(nextTotal / WEEK_MINUTES);
    if (absWeek !== this.lastAbsoluteWeek) {
      this.lastAbsoluteWeek = absWeek;
      this.events.emit("weekPassed", { week: absWeek });
    }

    this.advanceWeather(minutes);
  }

  private advanceWeather(minutes: number): void {
    this.state.weatherRemainingMinutes -= minutes;
    if (this.state.weatherRemainingMinutes > 0) return;

    const current = this.weatherRegistry.get(this.state.weatherId);
    if (!current) {
      this.state.weatherRemainingMinutes = 240;
      return;
    }

    const candidates = (current.transitions[this.state.season] ?? []).filter((t) => {
      if (t.onlyDay && !this.state.isDay) return false;
      if (t.onlyNight && this.state.isDay) return false;
      return this.weatherRegistry.has(t.to);
    });

    if (candidates.length === 0) {
      this.state.weatherRemainingMinutes = 240;
      return;
    }

    const chosen = this.rng.pickWeighted(candidates);
    const prev = this.state.weatherId;
    this.state.weatherId = chosen.to;
    this.state.weatherRemainingMinutes = this.rng.int(chosen.minMinutes, chosen.maxMinutes);

    if (prev !== chosen.to) {
      this.events.emit("weatherChanged", { from: prev, to: chosen.to });
    }
  }
}
