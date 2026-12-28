import type { WeatherDef } from "../engine/types.ts";

/**
 * Sample weather definitions & seasonal Markov transitions.
 * Easy to expand with storms, fog, or weather-reactive skill hooks.
 */
export const WEATHER_DEFS: WeatherDef[] = [
  {
    id: "clear",
    name: "Clear",
    color: "#e6f4ff",
    transitions: {
      spring: [
        { to: "sunny", weight: 55, minMinutes: 180, maxMinutes: 360, onlyDay: true },
        { to: "clear", weight: 40, minMinutes: 200, maxMinutes: 420, onlyNight: true },
        { to: "cloudy", weight: 30, minMinutes: 120, maxMinutes: 240 },
      ],
      summer: [
        { to: "sunny", weight: 70, minMinutes: 200, maxMinutes: 420, onlyDay: true },
        { to: "clear", weight: 50, minMinutes: 200, maxMinutes: 420, onlyNight: true },
        { to: "cloudy", weight: 20, minMinutes: 90, maxMinutes: 180 },
      ],
      autumn: [
        { to: "cloudy", weight: 45, minMinutes: 120, maxMinutes: 260 },
        { to: "sunny", weight: 35, minMinutes: 150, maxMinutes: 300, onlyDay: true },
        { to: "clear", weight: 35, minMinutes: 150, maxMinutes: 300, onlyNight: true },
      ],
      winter: [
        { to: "cloudy", weight: 50, minMinutes: 120, maxMinutes: 240 },
        { to: "snow", weight: 25, minMinutes: 90, maxMinutes: 220 },
        { to: "clear", weight: 25, minMinutes: 180, maxMinutes: 360 },
      ],
    },
  },
  {
    id: "sunny",
    name: "Sunny",
    color: "#ffe47a",
    transitions: {
      spring: [
        { to: "sunny", weight: 50, minMinutes: 180, maxMinutes: 360, onlyDay: true },
        { to: "clear", weight: 50, minMinutes: 180, maxMinutes: 360, onlyNight: true },
        { to: "cloudy", weight: 35, minMinutes: 120, maxMinutes: 220 },
      ],
      summer: [
        { to: "sunny", weight: 65, minMinutes: 200, maxMinutes: 420, onlyDay: true },
        { to: "clear", weight: 65, minMinutes: 200, maxMinutes: 420, onlyNight: true },
        { to: "cloudy", weight: 25, minMinutes: 100, maxMinutes: 180 },
      ],
      autumn: [
        { to: "cloudy", weight: 50, minMinutes: 120, maxMinutes: 240 },
        { to: "clear", weight: 35, minMinutes: 180, maxMinutes: 320 },
      ],
      winter: [
        { to: "cloudy", weight: 55, minMinutes: 120, maxMinutes: 240 },
        { to: "clear", weight: 45, minMinutes: 160, maxMinutes: 300 },
      ],
    },
  },
  {
    id: "cloudy",
    name: "Cloudy",
    color: "#b7c8dd",
    transitions: {
      spring: [
        { to: "rain", weight: 40, minMinutes: 90, maxMinutes: 200 },
        { to: "clear", weight: 35, minMinutes: 180, maxMinutes: 320 },
        { to: "cloudy", weight: 25, minMinutes: 90, maxMinutes: 180 },
      ],
      summer: [
        { to: "rain", weight: 35, minMinutes: 60, maxMinutes: 160 },
        { to: "sunny", weight: 45, minMinutes: 180, maxMinutes: 360, onlyDay: true },
        { to: "clear", weight: 45, minMinutes: 180, maxMinutes: 360, onlyNight: true },
      ],
      autumn: [
        { to: "rain", weight: 45, minMinutes: 100, maxMinutes: 220 },
        { to: "cloudy", weight: 30, minMinutes: 100, maxMinutes: 200 },
        { to: "clear", weight: 25, minMinutes: 160, maxMinutes: 280 },
      ],
      winter: [
        { to: "snow", weight: 50, minMinutes: 100, maxMinutes: 240 },
        { to: "cloudy", weight: 30, minMinutes: 90, maxMinutes: 180 },
        { to: "clear", weight: 20, minMinutes: 150, maxMinutes: 280 },
      ],
    },
  },
  {
    id: "rain",
    name: "Rain",
    color: "#7ad0ff",
    badge: "🌧",
    isRain: true,
    transitions: {
      spring: [
        { to: "cloudy", weight: 50, minMinutes: 90, maxMinutes: 180 },
        { to: "clear", weight: 35, minMinutes: 180, maxMinutes: 300 },
        { to: "rain", weight: 15, minMinutes: 60, maxMinutes: 140 },
      ],
      summer: [
        { to: "clear", weight: 55, minMinutes: 180, maxMinutes: 320 },
        { to: "cloudy", weight: 35, minMinutes: 80, maxMinutes: 150 },
        { to: "rain", weight: 10, minMinutes: 45, maxMinutes: 120 },
      ],
      autumn: [
        { to: "cloudy", weight: 50, minMinutes: 100, maxMinutes: 200 },
        { to: "rain", weight: 25, minMinutes: 80, maxMinutes: 160 },
        { to: "clear", weight: 25, minMinutes: 160, maxMinutes: 260 },
      ],
      winter: [
        { to: "snow", weight: 50, minMinutes: 90, maxMinutes: 180 },
        { to: "cloudy", weight: 50, minMinutes: 90, maxMinutes: 180 },
      ],
    },
  },
  {
    id: "snow",
    name: "Snow",
    color: "#ffffff",
    badge: "❄",
    isSnow: true,
    transitions: {
      spring: [{ to: "cloudy", weight: 100, minMinutes: 90, maxMinutes: 180 }],
      summer: [{ to: "clear", weight: 100, minMinutes: 180, maxMinutes: 300 }],
      autumn: [{ to: "cloudy", weight: 100, minMinutes: 90, maxMinutes: 180 }],
      winter: [
        { to: "cloudy", weight: 50, minMinutes: 90, maxMinutes: 200 },
        { to: "snow", weight: 30, minMinutes: 90, maxMinutes: 200 },
        { to: "clear", weight: 20, minMinutes: 150, maxMinutes: 300 },
      ],
    },
  },
];
