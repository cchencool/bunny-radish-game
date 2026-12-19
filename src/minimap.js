import { FIELD } from './world.js';

// 小雷达：把整个 FIELD 映射到角落小 canvas，解决"鼹鼠离屏看不见"的感知问题
export function createMinimap(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const PAD = 7;
  const sx = (W - PAD * 2) / (FIELD.maxX - FIELD.minX);
  const sz = (H - PAD * 2) / (FIELD.maxZ - FIELD.minZ);
  const px = x => PAD + (x - FIELD.minX) * sx;
  const pz = z => PAD + (z - FIELD.minZ) * sz;

  function update({ radishes, moles, burrows, plugged, players, player, t }) {
    ctx.clearRect(0, 0, W, H);
    // 土地底（不透明，保证可读性）
    ctx.fillStyle = '#4a2e16';
    ctx.fillRect(2, 2, W - 4, H - 4);

    // 地洞：open 深棕 / plug 灰
    for (const b of burrows) {
      ctx.fillStyle = plugged(b.i) ? '#9a9a9a' : '#241608';
      ctx.fillRect(px(b.x) - 2, pz(b.z) - 2, 4, 4);
    }

    // 萝卜彩点（按作物体色）；隐藏（off）/被扛走（carried）/不可见的萝卜不画
    for (const r of radishes) {
      const s = r.data.state;
      if (s === 'pulled' || s === 'stolen' || s === 'stolen-gone' || s === 'off' || s === 'carried') continue;
      if (!r.mesh.visible) continue;
      // 掉在地上的赃萝卜以实际掉落位置为准
      const rx = s === 'dropped' ? r.data.group.position.x : r.data.x;
      const rz = s === 'dropped' ? r.data.group.position.z : r.data.z;
      ctx.fillStyle = '#' + r.data.type.body.toString(16).padStart(6, '0');
      ctx.beginPath();
      ctx.arc(px(rx), pz(rz), s === 'ripe' ? 3 : 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 鼹鼠红点：stealing 加脉冲圈
    for (const m of moles) {
      const x = px(m.mesh.position.x), y = pz(m.mesh.position.z);
      ctx.fillStyle = '#e03131';
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, Math.PI * 2);
      ctx.fill();
      if (m.state === 'stealing') {
        const rr = 5 + Math.sin(t * 10) * 2;
        ctx.strokeStyle = 'rgba(224, 49, 49, .9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 玩家点：单人白点；双人按配色区分（描边保持可读）
    const dots = players && players.length
      ? players.map(pl => ({ pos: pl.bunny.group.position, tint: pl.tint }))
      : [{ pos: player, tint: 0xffffff }];
    for (const dot of dots) {
      ctx.fillStyle = `#${dot.tint.toString(16).padStart(6, '0')}`;
      ctx.strokeStyle = '#2b2320';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px(dot.pos.x), pz(dot.pos.z), 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  return { update };
}
