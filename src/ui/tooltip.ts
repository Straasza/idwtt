import { escapeHtml } from "./format.ts";

export interface TooltipData {
  title: string;
  body: string;
  footer?: string;
}

/**
 * Lightweight hover tooltip controller positioned safely inside the viewport.
 */
export class TooltipController {
  private readonly el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  attach(target: HTMLElement, getData: () => TooltipData | null): void {
    target.addEventListener("mouseenter", (ev) => {
      const data = getData();
      if (!data) return;
      this.show(data, ev.clientX, ev.clientY);
    });
    target.addEventListener("mousemove", (ev) => {
      if (this.el.classList.contains("hidden")) return;
      this.position(ev.clientX, ev.clientY);
    });
    target.addEventListener("mouseleave", () => this.hide());
  }

  show(data: TooltipData, clientX: number, clientY: number): void {
    const footerHtml = data.footer
      ? `<div class="tooltip-sep"></div><div class="tooltip-foot">${escapeHtml(data.footer)}</div>`
      : "";
    this.el.innerHTML =
      `<div class="tooltip-title">${escapeHtml(data.title)}</div>` +
      `<div>${escapeHtml(data.body)}</div>` +
      footerHtml;
    this.el.classList.remove("hidden");
    this.position(clientX, clientY);
  }

  hide(): void {
    this.el.classList.add("hidden");
  }

  private position(clientX: number, clientY: number): void {
    const pad = 14;
    const rect = this.el.getBoundingClientRect();
    let x = clientX + pad;
    let y = clientY + pad;
    if (x + rect.width > globalThis.innerWidth - 8) {
      x = Math.max(8, clientX - rect.width - pad);
    }
    if (y + rect.height > globalThis.innerHeight - 8) {
      y = Math.max(8, clientY - rect.height - pad);
    }
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
  }
}
