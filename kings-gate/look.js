/* Prebaked art for King's Gate. Loaded before game.js. Blits only at runtime. */
(function () {
  function canvas(w, h, dpr, draw) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * dpr));
    c.height = Math.max(1, Math.ceil(h * dpr));
    c.lw = w;
    c.lh = h;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(g, w, h);
    return c;
  }

  function rr(g, x, y, w, h, r) {
    if (!(w > 1) || !(h > 1)) return;
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + rad, y);
    g.arcTo(x + w, y, x + w, y + h, rad);
    g.arcTo(x + w, y + h, x, y + h, rad);
    g.arcTo(x, y + h, x, y, rad);
    g.arcTo(x, y, x + w, y, rad);
    g.closePath();
  }

  function tile(g, s, type) {
    g.clearRect(0, 0, s, s);
    const m = s * 0.06;
    g.save();
    g.shadowColor = 'rgba(30,16,8,0.45)';
    g.shadowBlur = s * 0.08;
    g.shadowOffsetY = s * 0.05;
    const shell = g.createLinearGradient(0, 0, s, s);
    shell.addColorStop(0, '#f7f4fb');
    shell.addColorStop(0.4, '#e4dfea');
    shell.addColorStop(1, '#9d96a8');
    g.fillStyle = shell;
    rr(g, m, m, s - m * 2, s - m * 2, s * 0.22);
    g.fill();
    g.restore();
    g.save();
    g.beginPath();
    rr(g, m, m, s - m * 2, s - m * 2, s * 0.22);
    g.clip();
    const well = g.createLinearGradient(0, 0, 0, s);
    well.addColorStop(0, 'rgba(70,55,80,0.28)');
    well.addColorStop(0.18, 'rgba(255,255,255,0.0)');
    well.addColorStop(1, 'rgba(255,255,255,0.35)');
    g.fillStyle = well;
    g.fillRect(0, 0, s, s);
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = Math.max(1, s * 0.03);
    rr(g, m + 1, m + 1, s - m * 2 - 2, s - m * 2 - 2, s * 0.2);
    g.stroke();

    g.save();
    g.translate(s / 2, s * 0.54);
    const u = s * 0.3;
    g.shadowColor = 'rgba(40,20,10,0.35)';
    g.shadowBlur = s * 0.06;
    g.shadowOffsetY = s * 0.04;
    if (type === 0) {
      g.beginPath();
      g.moveTo(0, -u * 1.42);
      g.lineTo(u * 1.08, -u * 0.28);
      g.lineTo(u * 0.66, u * 0.18);
      g.lineTo(0, u * 1.2);
      g.lineTo(-u * 0.66, u * 0.18);
      g.lineTo(-u * 1.08, -u * 0.28);
      g.closePath();
      const cg = g.createLinearGradient(-u, -u * 1.2, u * 0.8, u * 1.2);
      cg.addColorStop(0, '#ffe8ec');
      cg.addColorStop(0.22, '#ff5a70');
      cg.addColorStop(0.55, '#e1062e');
      cg.addColorStop(1, '#6a0416');
      g.fillStyle = cg;
      g.fill();
      g.shadowColor = 'transparent';
      g.beginPath();
      g.moveTo(0, -u * 1.42);
      g.lineTo(u * 0.5, -u * 0.22);
      g.lineTo(0, u * 0.02);
      g.lineTo(-u * 0.38, -u * 0.24);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.62)';
      g.fill();
      g.beginPath();
      g.moveTo(-u * 1.08, -u * 0.28);
      g.lineTo(0, u * 0.02);
      g.lineTo(-u * 0.66, u * 0.18);
      g.closePath();
      g.fillStyle = 'rgba(120,0,20,0.28)';
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.ellipse(-u * 0.28, -u * 0.82, u * 0.12, u * 0.3, -0.45, 0, Math.PI * 2);
      g.fill();
    } else if (type === 1) {
      const leaf = (ox, oy, rot) => {
        g.save();
        g.translate(ox, oy);
        g.rotate(rot);
        const lg = g.createRadialGradient(-u * 0.08, -u * 0.22, 1, 0, 0, u * 0.62);
        lg.addColorStop(0, '#e8ffc8');
        lg.addColorStop(0.35, '#3dce55');
        lg.addColorStop(1, '#0c6e22');
        g.fillStyle = lg;
        g.beginPath();
        g.ellipse(0, -u * 0.08, u * 0.4, u * 0.5, 0, 0, Math.PI * 2);
        g.fill();
        g.shadowColor = 'transparent';
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.beginPath();
        g.ellipse(-u * 0.08, -u * 0.22, u * 0.1, u * 0.18, -0.4, 0, Math.PI * 2);
        g.fill();
        g.restore();
      };
      leaf(0, -u * 0.46, 0);
      leaf(-u * 0.46, u * 0.1, -0.6);
      leaf(u * 0.46, u * 0.1, 0.6);
      g.shadowColor = 'transparent';
      g.strokeStyle = '#146828';
      g.lineWidth = Math.max(2, s * 0.05);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, u * 0.08);
      g.quadraticCurveTo(u * 0.08, u * 0.5, 0, u * 0.92);
      g.stroke();
    } else {
      const bg = g.createLinearGradient(-u, -u, u, u);
      bg.addColorStop(0, '#fff8d0');
      bg.addColorStop(0.3, '#ffd34a');
      bg.addColorStop(0.68, '#e09410');
      bg.addColorStop(1, '#7a4804');
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(-u * 0.26, -u * 0.78);
      g.quadraticCurveTo(0, -u * 1.35, u * 0.26, -u * 0.78);
      g.bezierCurveTo(u * 0.85, -u * 0.2, u * 1.08, u * 0.12, u * 0.92, u * 0.32);
      g.quadraticCurveTo(0, u * 0.7, -u * 0.92, u * 0.32);
      g.bezierCurveTo(-u * 1.08, u * 0.12, -u * 0.85, -u * 0.2, -u * 0.26, -u * 0.78);
      g.closePath();
      g.fill();
      g.shadowColor = 'transparent';
      g.fillStyle = '#a86808';
      rr(g, -u * 1.05, u * 0.18, u * 2.1, u * 0.2, u * 0.06);
      g.fill();
      g.fillStyle = '#ffe7a4';
      g.fillRect(-u * 0.9, u * 0.2, u * 1.8, u * 0.05);
      g.fillStyle = '#6a3c04';
      g.beginPath();
      g.arc(0, u * 0.58, u * 0.15, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.ellipse(-u * 0.12, -u * 0.5, u * 0.1, u * 0.26, -0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  function paintKing(g, W, H, pose) {
    g.clearRect(0, 0, W, H);
    g.save();
    g.scale(W / 340, H / 460);
    const lean = pose === 'strain' ? 1 : pose === 'fear' ? -0.35 : 0;
    g.translate(lean * 18, 0);

    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath();
    g.ellipse(150, 442, 78, 12, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#1e3f86';
    rr(g, 168, 360, 36, 70, 12); g.fill();
    g.fillStyle = '#5a3014';
    rr(g, 158, 412, 56, 28, 8); g.fill();
    g.fillStyle = '#e6b84a';
    g.fillRect(162, 416, 46, 6);

    g.fillStyle = '#2c5cc0';
    rr(g, 78, 352, 40, 78, 14); g.fill();
    g.fillStyle = '#7a4820';
    rr(g, 64, 416, 64, 30, 8); g.fill();
    g.fillStyle = '#f0c85a';
    g.fillRect(70, 420, 50, 6);

    const robe = g.createLinearGradient(40, 140, 220, 400);
    robe.addColorStop(0, '#ff7a82');
    robe.addColorStop(0.35, '#e42738');
    robe.addColorStop(1, '#8e101c');
    g.fillStyle = robe;
    g.beginPath();
    if (pose === 'cheer') {
      g.moveTo(90, 168);
      g.quadraticCurveTo(40, 250, 48, 360);
      g.lineTo(230, 372);
      g.quadraticCurveTo(250, 230, 200, 160);
      g.quadraticCurveTo(150, 130, 90, 168);
    } else if (pose === 'fear') {
      g.moveTo(120, 180);
      g.quadraticCurveTo(90, 260, 110, 368);
      g.lineTo(270, 360);
      g.quadraticCurveTo(250, 220, 210, 170);
      g.quadraticCurveTo(160, 140, 120, 180);
    } else {
      g.moveTo(36, 210);
      g.quadraticCurveTo(18, 300, 40, 378);
      g.lineTo(210, 392);
      g.quadraticCurveTo(236, 250, 190, 168);
      g.quadraticCurveTo(110, 130, 36, 210);
    }
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.ellipse(pose === 'strain' ? 90 : 130, 230, 28, 46, -0.6, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#f6f1e6';
    const hemY = pose === 'strain' ? 360 : 348;
    const hemX = pose === 'strain' ? 36 : pose === 'fear' ? 108 : 48;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.arc(hemX + i * 26, hemY, 13, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.ellipse(pose === 'strain' ? 100 : 140, 188, 28, 16, -0.4, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#f0c14a';
    rr(g, hemX + 8, hemY - 40, 150, 16, 6); g.fill();
    g.fillStyle = '#c42030';
    g.beginPath();
    g.arc(hemX + 78, hemY - 32, 8, 0, Math.PI * 2);
    g.fill();

    const sleeve = (x0, y0, x1, y1) => {
      g.strokeStyle = '#f3d27a';
      g.lineWidth = 26;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.strokeStyle = '#fffaf0';
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(x0 * 0.65 + x1 * 0.35, y0 * 0.65 + y1 * 0.35);
      g.lineTo(x0 * 0.4 + x1 * 0.6, y0 * 0.4 + y1 * 0.6);
      g.stroke();
      g.strokeStyle = '#d7a84a';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x0 * 0.78 + x1 * 0.22, y0 * 0.78 + y1 * 0.22);
      g.lineTo(x0 * 0.55 + x1 * 0.45, y0 * 0.55 + y1 * 0.45);
      g.stroke();
      g.fillStyle = '#f0c09a';
      g.beginPath();
      g.arc(x1, y1, 14, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#c48a70';
      g.lineWidth = 2;
      g.stroke();
    };
    if (pose === 'cheer') {
      sleeve(150, 200, 168, 78);
      sleeve(160, 230, 210, 150);
    } else if (pose === 'fear') {
      sleeve(160, 210, 70, 200);
      sleeve(170, 240, 90, 250);
    } else {
      sleeve(70, 200, 16, 230);
      sleeve(86, 240, 22, 292);
    }

    const hx = pose === 'strain' ? 118 : pose === 'fear' ? 168 : 150;
    const hy = pose === 'cheer' ? 128 : 142;
    g.fillStyle = '#f6c7a4';
    g.beginPath();
    g.arc(hx, hy, 50, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e8b090';
    g.beginPath();
    g.ellipse(hx + 36, hy + 4, 12, 16, 0.3, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#6b3d22';
    g.beginPath();
    g.moveTo(hx - 20, hy - 6);
    g.quadraticCurveTo(hx - 70, hy + 20, hx - 48, hy + 58);
    g.quadraticCurveTo(hx - 10, hy + 78, hx + 24, hy + 36);
    g.quadraticCurveTo(hx + 8, hy + 8, hx - 8, hy - 24);
    g.closePath();
    g.fill();
    g.fillStyle = '#8a5530';
    g.beginPath();
    g.ellipse(hx - 34, hy + 10, 22, 12, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#efb48c';
    g.beginPath();
    g.ellipse(hx - 46, hy + 8, 16, 11, 0.2, 0, Math.PI * 2);
    g.fill();

    const eyeS = pose === 'fear' ? 1.35 : 1;
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(hx - 22, hy - 8, 11, 12 * eyeS, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2a2118';
    g.beginPath();
    g.arc(hx - 26, hy - 6, pose === 'fear' ? 6 : 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(hx - 28, hy - 9, 2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#5a3218';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.beginPath();
    if (pose === 'fear') g.moveTo(hx - 36, hy - 28), g.quadraticCurveTo(hx - 22, hy - 36, hx - 8, hy - 26);
    else if (pose === 'cheer') g.moveTo(hx - 36, hy - 22), g.quadraticCurveTo(hx - 22, hy - 18, hx - 8, hy - 24);
    else g.moveTo(hx - 38, hy - 26), g.quadraticCurveTo(hx - 22, hy - 16, hx - 6, hy - 24);
    g.stroke();

    g.strokeStyle = '#5a3218';
    g.lineWidth = 3;
    g.beginPath();
    if (pose === 'cheer') {
      g.arc(hx - 28, hy + 16, 10, 0.15, Math.PI - 0.2);
    } else if (pose === 'fear') {
      g.ellipse(hx - 28, hy + 22, 8, 10, 0, 0, Math.PI * 2);
      g.fillStyle = '#3a1820';
      g.fill();
    } else {
      g.moveTo(hx - 40, hy + 18);
      g.quadraticCurveTo(hx - 28, hy + 24, hx - 16, hy + 16);
    }
    if (pose !== 'fear') g.stroke();

    if (pose === 'strain') {
      g.fillStyle = 'rgba(120,180,255,0.85)';
      g.beginPath();
      g.ellipse(hx + 28, hy + 18, 5, 8, 0.4, 0, Math.PI * 2);
      g.fill();
    }

    g.fillStyle = '#f2c44e';
    g.beginPath();
    g.moveTo(hx - 46, hy - 36);
    g.lineTo(hx - 40, hy - 78);
    g.lineTo(hx - 18, hy - 46);
    g.lineTo(hx, hy - 92);
    g.lineTo(hx + 18, hy - 46);
    g.lineTo(hx + 42, hy - 76);
    g.lineTo(hx + 46, hy - 34);
    g.closePath();
    g.fill();
    g.strokeStyle = '#b88616';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#e23b3b';
    g.beginPath();
    g.arc(hx, hy - 70, 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3b7de2';
    g.beginPath();
    g.arc(hx - 22, hy - 58, 3.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function paintScale(g, S) {
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(S / 2, S / 2);
    g.beginPath();
    g.moveTo(0, -S * 0.42);
    g.quadraticCurveTo(S * 0.46, -S * 0.05, S * 0.28, S * 0.32);
    g.quadraticCurveTo(0, S * 0.48, -S * 0.28, S * 0.32);
    g.quadraticCurveTo(-S * 0.46, -S * 0.05, 0, -S * 0.42);
    g.closePath();
    const grd = g.createLinearGradient(0, -S * 0.4, 0, S * 0.45);
    grd.addColorStop(0, '#d8f58a');
    grd.addColorStop(0.35, '#6fce45');
    grd.addColorStop(1, '#1f7a28');
    g.fillStyle = grd;
    g.fill();
    g.strokeStyle = 'rgba(10,60,16,0.55)';
    g.lineWidth = S * 0.04;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(-S * 0.08, -S * 0.12, S * 0.12, S * 0.16, -0.4, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function paintHead(g, W, H, tongue) {
    g.clearRect(0, 0, W, H);
    g.save();
    g.translate(W * 0.42, H * 0.55);
    const crest = g.createLinearGradient(0, -H * 0.45, 0, H * 0.2);
    crest.addColorStop(0, '#c6f06a');
    crest.addColorStop(1, '#2f8f2c');
    g.fillStyle = crest;
    g.beginPath();
    g.moveTo(-W * 0.05, -H * 0.08);
    g.lineTo(-W * 0.02, -H * 0.42);
    g.lineTo(W * 0.08, -H * 0.12);
    g.lineTo(W * 0.12, -H * 0.36);
    g.lineTo(W * 0.2, -H * 0.08);
    g.fill();
    const body = g.createRadialGradient(-W * 0.08, -H * 0.08, 8, 0, 0, W * 0.42);
    body.addColorStop(0, '#e7ffb0');
    body.addColorStop(0.4, '#7ed24e');
    body.addColorStop(1, '#1d6e28');
    g.fillStyle = body;
    g.beginPath();
    g.ellipse(0, 0, W * 0.34, H * 0.32, 0.05, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(W * 0.22, H * 0.04, W * 0.2, H * 0.16, 0.15, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1d5c28';
    g.beginPath();
    g.ellipse(-W * 0.16, -H * 0.02, W * 0.1, H * 0.08, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fffef4';
    g.beginPath();
    g.ellipse(-W * 0.02, -H * 0.06, W * 0.09, H * 0.11, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f0d24a';
    g.beginPath();
    g.arc(W * 0.0, -H * 0.05, W * 0.045, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1a120c';
    g.beginPath();
    g.arc(W * 0.012, -H * 0.05, W * 0.026, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(-W * 0.004, -H * 0.07, W * 0.012, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#145c20';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-W * 0.1, -H * 0.16);
    g.quadraticCurveTo(-W * 0.02, -H * 0.2, W * 0.06, -H * 0.14);
    g.stroke();
    g.fillStyle = '#f4fff0';
    g.beginPath();
    g.moveTo(W * 0.28, H * 0.02);
    g.lineTo(W * 0.4, H * 0.08);
    g.lineTo(W * 0.3, H * 0.1);
    g.fill();
    if (tongue) {
      g.strokeStyle = '#e23b4a';
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(W * 0.32, H * 0.08);
      g.quadraticCurveTo(W * 0.48, H * 0.16, W * 0.42, H * 0.22);
      g.moveTo(W * 0.4, H * 0.14);
      g.quadraticCurveTo(W * 0.5, H * 0.2, W * 0.46, H * 0.26);
      g.stroke();
    }
    g.restore();
  }

  function paintStone(g, S, seed) {
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(seed * 0.4);
    g.beginPath();
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const mag = S * (0.32 + ((seed * 5 + i * 3) % 4) * 0.018);
      const x = Math.cos(a) * mag;
      const y = Math.sin(a) * mag * 0.86;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    const tones = [
      ['#f4f7fb', '#8b98a8', '#2c3440'],
      ['#e4eaf1', '#738294', '#242b34'],
      ['#d9e0e8', '#667486', '#1e242c'],
      ['#efe6da', '#8a7d70', '#322c28'],
    ][seed % 4];
    const grd = g.createRadialGradient(-S * 0.1, -S * 0.12, S * 0.04, 0, S * 0.04, S * 0.4);
    grd.addColorStop(0, tones[0]);
    grd.addColorStop(0.45, tones[1]);
    grd.addColorStop(1, tones[2]);
    g.fillStyle = grd;
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(-S * 0.08, -S * 0.1, S * 0.1, S * 0.05, -0.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function paintNugget(g, S, glint) {
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(S / 2, S / 2);
    g.beginPath();
    g.moveTo(-S * 0.22, -S * 0.02);
    g.bezierCurveTo(-S * 0.34, -S * 0.16, -S * 0.08, -S * 0.28, S * 0.08, -S * 0.16);
    g.bezierCurveTo(S * 0.28, -S * 0.08, S * 0.32, S * 0.08, S * 0.16, S * 0.18);
    g.bezierCurveTo(S * 0.02, S * 0.3, -S * 0.16, S * 0.24, -S * 0.26, S * 0.1);
    g.bezierCurveTo(-S * 0.34, S * 0.02, -S * 0.3, -S * 0.02, -S * 0.22, -S * 0.02);
    g.closePath();
    const grd = g.createRadialGradient(-S * 0.06, -S * 0.08, 2, 0, 0, S * 0.34);
    grd.addColorStop(0, '#fff6c0');
    grd.addColorStop(0.4, '#ffcf3a');
    grd.addColorStop(0.78, '#d8880c');
    grd.addColorStop(1, '#7a4204');
    g.fillStyle = grd;
    g.fill();
    g.strokeStyle = 'rgba(90,40,0,0.45)';
    g.lineWidth = 2;
    g.stroke();
    const gx = [-0.08, 0.06, -0.02][glint];
    const gy = [-0.1, -0.02, 0.06][glint];
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.ellipse(S * gx, S * gy, S * 0.055, S * 0.028, -0.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function paintWood(g, W, H) {
    g.clearRect(0, 0, W, H);
    const base = g.createLinearGradient(0, 0, W, 0);
    base.addColorStop(0, '#f0c48a');
    base.addColorStop(0.18, '#e0a45a');
    base.addColorStop(0.5, '#c47a32');
    base.addColorStop(0.82, '#a86424');
    base.addColorStop(1, '#6a3a12');
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(90,40,8,0.35)';
    g.lineWidth = 1.2;
    for (let y = 8; y < H; y += 14) {
      g.beginPath();
      g.moveTo(3, y);
      g.bezierCurveTo(W * 0.3, y + 4, W * 0.6, y - 3, W - 4, y + 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(90,40,10,0.25)';
    g.beginPath();
    g.ellipse(W * 0.55, H * 0.35, W * 0.18, H * 0.06, 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(1, 0, 3, H);
  }

  function paintSpark(g, S) {
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(S / 2, S / 2);
    g.fillStyle = '#fff8d0';
    g.beginPath();
    g.moveTo(0, -S * 0.46);
    g.lineTo(S * 0.08, -S * 0.08);
    g.lineTo(S * 0.46, 0);
    g.lineTo(S * 0.08, S * 0.08);
    g.lineTo(0, S * 0.46);
    g.lineTo(-S * 0.08, S * 0.08);
    g.lineTo(-S * 0.46, 0);
    g.lineTo(-S * 0.08, -S * 0.08);
    g.closePath();
    g.fill();
    g.restore();
  }

  function paintDust(g, S) {
    g.clearRect(0, 0, S, S);
    g.fillStyle = 'rgba(180,160,130,0.85)';
    g.beginPath();
    g.arc(S * 0.5, S * 0.5, S * 0.28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,240,210,0.7)';
    g.beginPath();
    g.arc(S * 0.38, S * 0.4, S * 0.12, 0, Math.PI * 2);
    g.fill();
  }

  const Look = {
    dpr: 1,
    king: {},
    rocks: [],
    gold: [],
    tile(g, s, type) { tile(g, s, type); },
    bake(dpr) {
      if (this.dpr === dpr && this.king.strain) return;
      this.dpr = dpr;
      const bakeK = (pose, handX) => {
        const c = canvas(340, 460, dpr, (g) => paintKing(g, 340, 460, pose));
        c.handX = handX;
        return c;
      };
      this.king.strain = bakeK('strain', 22);
      this.king.cheer = bakeK('cheer', 90);
      this.king.fear = bakeK('fear', 70);
      this.scale = canvas(96, 96, dpr, (g) => paintScale(g, 96));
      this.head = canvas(280, 180, dpr, (g) => paintHead(g, 280, 180, false));
      this.headTongue = canvas(280, 180, dpr, (g) => paintHead(g, 280, 180, true));
      this.wood = canvas(48, 256, dpr, (g) => paintWood(g, 48, 256));
      this.spark = canvas(64, 64, dpr, (g) => paintSpark(g, 64));
      this.dust = canvas(48, 48, dpr, (g) => paintDust(g, 48));
      this.rocks = [0, 1, 2, 3].map((i) => canvas(96, 96, dpr, (g) => paintStone(g, 96, i + 2)));
      this.gold = [0, 1, 2].map((i) => canvas(96, 96, dpr, (g) => paintNugget(g, 96, i)));
    },
    blitKing(ctx, footX, footY, h, pose) {
      const key = pose && pose.win ? 'cheer' : (pose && pose.fear ? 'fear' : 'strain');
      const spr = this.king[key];
      if (!spr) return;
      const scale = h / spr.lh;
      ctx.drawImage(
        spr,
        footX - spr.handX * scale,
        footY - spr.lh * scale - ((pose && pose.hop) || 0),
        spr.lw * scale,
        h
      );
    },
  };

  window.Look = Look;
})();
