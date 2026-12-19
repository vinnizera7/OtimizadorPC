const si = require('systeminformation');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

async function getStats() {
  const [load, mem, graphics, fsSize, temp, cpu, time, procs] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.graphics(),
    si.fsSize(),
    si.cpuTemperature().catch(() => ({ main: null })),
    si.cpu(),
    si.time(),
    si.processes(),
  ]);

  const gpu = graphics.controllers.find((c) => c.vendor) || graphics.controllers[0] || {};
  const disk = fsSize.find((d) => d.mount && d.mount.toUpperCase().startsWith('C')) || fsSize[0] || {};

  const cpuLoad = Math.round(load.currentLoad);
  const ramPct = mem.total ? Math.round((mem.active / mem.total) * 100) : 0;
  const diskPct = Math.round(disk.use || 0);

  // Pontuação: começa em 100 e desconta por uso excessivo de CPU, RAM e disco.
  const penalidades =
    Math.max(0, ramPct - 70) * 1.2 +
    Math.max(0, diskPct - 85) * 1.5 +
    Math.max(0, cpuLoad - 60) * 0.4;
  const score = Math.round(clamp(100 - penalidades, 0, 100));

  return {
    score,
    uptimeSec: Math.floor(time.uptime),
    cpu: {
      nome: `${cpu.manufacturer} ${cpu.brand}`,
      nucleos: cpu.physicalCores,
      threads: cpu.cores,
      carga: cpuLoad,
      temp: temp.main != null ? Math.round(temp.main) : null,
      velocidadeGHz: cpu.speed,
    },
    ram: {
      totalGB: +(mem.total / 1024 ** 3).toFixed(1),
      emUsoGB: +(mem.active / 1024 ** 3).toFixed(1),
      pct: ramPct,
    },
    gpu: {
      nome: gpu.model || 'Não detectada',
      vramGB: gpu.vram ? +(gpu.vram / 1024).toFixed(1) : null,
      temp: gpu.temperatureGpu ?? null,
      uso: gpu.utilizationGpu ?? null,
      clockMHz: gpu.clockCore ?? null,
    },
    disco: {
      nome: disk.mount || 'C:',
      totalGB: +(disk.size / 1024 ** 3).toFixed(0),
      livreGB: +((disk.size - disk.used) / 1024 ** 3).toFixed(1),
      pct: diskPct,
    },
    processos: procs.all,
  };
}

module.exports = { getStats };
