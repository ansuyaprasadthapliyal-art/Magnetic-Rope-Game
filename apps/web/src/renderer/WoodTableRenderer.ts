import type { SurfaceTheme } from '@mrg/physics';

/**
 * Generates and caches a sunlit procedural tabletop texture (Oak/Walnut Wood,
 * Tournament Felt, or Frosted Slate/Ice) for locked 60fps rendering.
 */
class WoodTableRenderer {
  private cache = new Map<string, HTMLCanvasElement>();

  private getSurface(
    width: number,
    height: number,
    surface: SurfaceTheme
  ): HTMLCanvasElement {
    const key = `${surface}:${Math.round(width)}:${Math.round(height)}`;
    let offscreen = this.cache.get(key);
    if (!offscreen) {
      offscreen = this.bakeSurface(
        Math.max(1, Math.round(width)),
        Math.max(1, Math.round(height)),
        surface
      );
      if (this.cache.size > 6) this.cache.clear();
      this.cache.set(key, offscreen);
    }
    return offscreen;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    surface: SurfaceTheme
  ): void {
    ctx.drawImage(this.getSurface(width, height, surface), 0, 0, width, height);
  }

  /** Cached texture as a data URL, used for a static CSS background layer. */
  getSurfaceDataUrl(width: number, height: number, surface: SurfaceTheme): string {
    return this.getSurface(width, height, surface).toDataURL('image/jpeg', 0.9);
  }

  private bakeSurface(w: number, h: number, surface: SurfaceTheme): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    if (surface === 'WOOD') {
      // Sunlit warm oak/walnut base
      const baseGrad = ctx.createRadialGradient(w * 0.62, h * 0.25, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      baseGrad.addColorStop(0, '#a66f3a');
      baseGrad.addColorStop(0.45, '#7a4b25');
      baseGrad.addColorStop(1, '#361e0f');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle horizontal plank seams & organic wood grain lines
      const plankCount = 5;
      const plankH = h / plankCount;
      for (let p = 0; p < plankCount; p++) {
        const py = p * plankH;
        ctx.fillStyle = p % 2 === 0 ? 'rgba(255, 220, 175, 0.02)' : 'rgba(20, 10, 4, 0.035)';
        ctx.fillRect(0, py, w, plankH);

        ctx.strokeStyle = 'rgba(28, 14, 6, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
        ctx.stroke();

        // Fine grain streaks
        for (let g = 0; g < 18; g++) {
          const gy = py + ((g + 0.5) / 18) * plankH;
          ctx.strokeStyle = g % 3 === 0 ? 'rgba(255, 212, 160, 0.045)' : 'rgba(32, 16, 6, 0.09)';
          ctx.lineWidth = 0.8 + (g % 2) * 0.6;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          for (let x = 0; x <= w; x += 48) {
            const wave = Math.sin(x * 0.012 + p * 2.1 + g) * 2.5;
            ctx.lineTo(x, gy + wave);
          }
          ctx.stroke();
        }
      }
    } else if (surface === 'FELT') {
      const grad = ctx.createRadialGradient(w * 0.58, h * 0.3, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      grad.addColorStop(0, '#235943');
      grad.addColorStop(0.55, '#173d2e');
      grad.addColorStop(1, '#0b2118');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createRadialGradient(w * 0.58, h * 0.3, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      grad.addColorStop(0, '#2a4d66');
      grad.addColorStop(0.55, '#183245');
      grad.addColorStop(1, '#0c1a26');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Directional upper-right sunlight warmth + soft edge depth-of-field vignette
    const sun = ctx.createRadialGradient(w * 0.78, h * 0.14, 10, w * 0.68, h * 0.22, Math.max(w, h) * 0.6);
    sun.addColorStop(0, 'rgba(255, 224, 165, 0.18)');
    sun.addColorStop(1, 'rgba(255, 224, 165, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.32, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(10, 6, 3, 0.55)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    return canvas;
  }
}

export const woodTableRenderer = new WoodTableRenderer();
