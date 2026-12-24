export interface Point2D {
  x: number;
  y: number;
}

/**
 * Renders the burnt-orange braided nylon/paracord rope with a 2.5D contact shadow,
 * woven strand highlights, and a physical overhand knot + cord tails at 6 o'clock.
 */
export function drawBraidedRope(
  ctx: CanvasRenderingContext2D,
  ropePts: Point2D[],
  yScale: number,
  simple = false
): void {
  if (ropePts.length < 3) return;
  const n = ropePts.length;

  const traceSmoothLoop = (ox = 0, oy = 0) => {
    ctx.beginPath();
    const firstMidX = (ropePts[n - 1].x + ropePts[0].x) / 2 + ox;
    const firstMidY = ((ropePts[n - 1].y + ropePts[0].y) / 2) * yScale + oy;
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < n; i++) {
      const curr = ropePts[i];
      const next = ropePts[(i + 1) % n];
      const midX = (curr.x + next.x) / 2 + ox;
      const midY = ((curr.y + next.y) / 2) * yScale + oy;
      ctx.quadraticCurveTo(curr.x + ox, curr.y * yScale + oy, midX, midY);
    }
    ctx.closePath();
  };

  // 1. Directional contact shadow (sun from upper-right -> shadow lower-left)
  ctx.save();
  traceSmoothLoop(-4, 6);
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(15, 7, 2, 0.44)';
  ctx.stroke();
  ctx.restore();

  // 2. Subtle warm arena interior sheen
  traceSmoothLoop(0, 0);
  ctx.fillStyle = 'rgba(255, 228, 185, 0.035)';
  ctx.fill();

  // 3. Underside shadow cord rim
  traceSmoothLoop(0, 1.5);
  ctx.lineWidth = 11.5;
  ctx.strokeStyle = '#7a2406';
  ctx.stroke();

  // 4. Primary burnt-orange cord body
  traceSmoothLoop(0, 0);
  ctx.lineWidth = 9.5;
  ctx.strokeStyle = '#d94e14';
  ctx.stroke();

  // 5. Braided weave texture (dashed diagonal highlights along sunlit top)
  if (!simple) {
    ctx.save();
    traceSmoothLoop(0.5, -1);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#f46f27';
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 6. Specular strand glint
    ctx.save();
    traceSmoothLoop(0.8, -1.8);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 208, 165, 0.48)';
    ctx.setLineDash([4, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 7. Physical Knot + Two Cord Tails at bottom-most vertex (6 o'clock)
  let bottomIdx = 0;
  for (let i = 1; i < n; i++) {
    if (ropePts[i].y > ropePts[bottomIdx].y) {
      bottomIdx = i;
    }
  }
  const knotPt = { x: ropePts[bottomIdx].x, y: ropePts[bottomIdx].y * yScale };
  const prevPt = ropePts[(bottomIdx - 1 + n) % n];
  const nextPt = ropePts[(bottomIdx + 1) % n];
  const tx = nextPt.x - prevPt.x;
  const ty = (nextPt.y - prevPt.y) * yScale;
  const angle = Math.atan2(ty, tx);

  ctx.save();
  ctx.translate(knotPt.x, knotPt.y);
  ctx.rotate(angle);

  // Two short cord tails hanging downward
  for (const tailOffset of [-3.5, 3.5]) {
    ctx.beginPath();
    ctx.moveTo(tailOffset, 4);
    ctx.quadraticCurveTo(tailOffset * 1.4, 16, tailOffset * 1.8, 25);
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7a2406';
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.strokeStyle = '#d94e14';
    ctx.stroke();

    // Sealed cord tip
    ctx.beginPath();
    ctx.arc(tailOffset * 1.8, 25, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#2a1810';
    ctx.fill();
  }

  // Knot shadow
  ctx.beginPath();
  ctx.ellipse(-2, 4, 11, 8.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 7, 2, 0.45)';
  ctx.fill();

  // Knotted cord wraps
  const knotGrad = ctx.createRadialGradient(-2, -3, 2, 0, 0, 12);
  knotGrad.addColorStop(0, '#f46f27');
  knotGrad.addColorStop(0.65, '#c9430e');
  knotGrad.addColorStop(1, '#681c04');
  ctx.beginPath();
  ctx.ellipse(0, 0, 10.5, 8, 0.15, 0, Math.PI * 2);
  ctx.fillStyle = knotGrad;
  ctx.fill();

  // Center knot crease
  ctx.beginPath();
  ctx.moveTo(-6, -2);
  ctx.quadraticCurveTo(0, 3, 6, -1);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(60, 14, 2, 0.65)';
  ctx.stroke();

  ctx.restore();
}
