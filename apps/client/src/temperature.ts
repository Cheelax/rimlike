import { EVENT_STRIDE, formatTemperature, WEATHER_LABELS } from "./render/terrain";
import type { FrameMessage } from "./worker/protocol";

type Reading = Pick<FrameMessage, "temperature" | "weather" | "tick" | "ticksPerDay" | "events">;

/** Le journal est borné. Conserver l'annonce pendant la journée indiquée par les événements 24/25. */
export class TemperatureNotice {
  private episode?: { end: number; name: string; offset: string };
  private previous?: { temperature: number; weather: number };
  private transition = "";
  private until = 0;

  read(f: Reading, now: number): string {
    const before = this.previous;
    const prior = this.episode;
    for (let i = f.events.length - EVENT_STRIDE; i >= 0; i -= EVENT_STRIDE) {
      const kind = f.events[i + 2];
      if (kind !== 24 && kind !== 25) continue;
      const end = (f.events[i + 1] >>> 0) + f.ticksPerDay;
      if (end > f.tick) {
        this.episode = {
          end, name: kind === 24 ? "Coup de froid" : "Canicule",
          offset: (kind === 24 ? "−" : "+") + formatTemperature(f.events[i + 3]),
        };
      }
      break;
    }
    const ended = prior && f.tick >= prior.end;
    if (this.episode && f.tick >= this.episode.end) this.episode = undefined;
    if (before && (ended || before.weather !== f.weather || Math.abs(before.temperature - f.temperature) >= 30)) {
      const causes = [];
      if (ended) causes.push(prior.name === "Canicule" ? "Fin de canicule" : "Fin du coup de froid");
      if (before.weather !== f.weather) causes.push(`${WEATHER_LABELS[before.weather]} → ${WEATHER_LABELS[f.weather]}`);
      this.transition = [`${formatTemperature(before.temperature)} → ${formatTemperature(f.temperature)}`, ...causes].join(" · ");
      this.until = now + 8000;
    }
    this.previous = { temperature: f.temperature, weather: f.weather };
    const active = this.episode;
    return [active && `${active.name} ${active.offset}`, now < this.until && this.transition].filter(Boolean).join(" · ");
  }
}
