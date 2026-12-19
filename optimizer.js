const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const HIGH_PERF = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e';
const PROFILE = 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile';
const RUN_KEYS = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'];

// Ajustes de registro reversíveis (nenhum desliga segurança do Windows).
const TWEAKS = [
  { id: 'telemetria', nome: 'Reduzir telemetria', desc: 'Limita a coleta de dados de diagnóstico.', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', val: 'AllowTelemetry', type: 'REG_DWORD', on: '0' },
  { id: 'bg_apps', nome: 'Apps em segundo plano off', desc: 'Impede apps da Store de rodarem sem uso.', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications', val: 'GlobalUserDisabled', type: 'REG_DWORD', on: '1' },
  { id: 'gamemode', nome: 'Modo de Jogo', desc: 'Dá prioridade de recursos ao jogo em primeiro plano.', key: 'HKCU\\Software\\Microsoft\\GameBar', val: 'AutoGameModeEnabled', type: 'REG_DWORD', on: '1' },
  { id: 'gamedvr', nome: 'Desativar Game DVR', desc: 'Para a gravação em segundo plano.', key: 'HKCU\\System\\GameConfigStore', val: 'GameDVR_Enabled', type: 'REG_DWORD', on: '0' },
  { id: 'hags', nome: 'Agendamento de GPU (HAGS)', desc: 'GPU gerencia a própria fila de quadros. Pode exigir reinício.', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', val: 'HwSchMode', type: 'REG_DWORD', on: '2' },
  { id: 'responsividade', nome: 'Prioridade para jogos', desc: 'Reserva mais CPU para apps em primeiro plano.', key: PROFILE, val: 'SystemResponsiveness', type: 'REG_DWORD', on: '10' },
  { id: 'net_throttle', nome: 'Remover limitador de rede', desc: 'Remove a limitação de pacotes de multimídia.', key: PROFILE, val: 'NetworkThrottlingIndex', type: 'REG_DWORD', on: '4294967295' },
  { id: 'animacoes', nome: 'Desativar animações', desc: 'Remove a animação de minimizar e maximizar.', key: 'HKCU\\Control Panel\\Desktop\\WindowMetrics', val: 'MinAnimate', type: 'REG_SZ', on: '0' },
  { id: 'efeitos', nome: 'Efeitos visuais: desempenho', desc: 'Modo de melhor desempenho dos efeitos do Windows.', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects', val: 'VisualFXSetting', type: 'REG_DWORD', on: '2' },
  { id: 'sugestoes', nome: 'Sem sugestões no Iniciar', desc: 'Remove anúncios e sugestões do menu Iniciar.', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', val: 'SubscribedContent-338389Enabled', type: 'REG_DWORD', on: '0' },
];

const SERVICOS = [
  { id: 'DiagTrack', nome: 'Telemetria (DiagTrack)' },
  { id: 'dmwappushservice', nome: 'WAP Push de telemetria' },
  { id: 'RetailDemo', nome: 'Demo de varejo' },
  { id: 'MapsBroker', nome: 'Gerenciador de mapas offline' },
  { id: 'Fax', nome: 'Fax' },
];

const backupFile = () => path.join(app.getPath('userData'), 'backup.json');
const loadBackup = () => (fs.existsSync(backupFile()) ? JSON.parse(fs.readFileSync(backupFile(), 'utf8')) : {});
const saveBackup = (d) => fs.writeFileSync(backupFile(), JSON.stringify(d, null, 2));

function exec(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: (stdout || stderr || '').toString().trim() });
    });
  });
}
const ps = (script) => exec('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script]);

// ----- registro -----
async function regRead(key, val) {
  const r = await exec('reg', ['query', key, '/v', val]);
  if (!r.ok) return null;
  const line = r.out.split(/\r?\n/).find((l) => l.includes(val));
  if (!line) return null;
  const m = line.trim().match(/^\S+\s+(REG_\w+)\s+(.*)$/);
  return m ? { type: m[1], data: m[2].trim() } : null;
}

async function setTweak(t) {
  const data = loadBackup();
  data.tweaks = data.tweaks || {};
  if (!(t.id in data.tweaks)) data.tweaks[t.id] = await regRead(t.key, t.val) || { existe: false };
  const r = await exec('reg', ['add', t.key, '/v', t.val, '/t', t.type, '/d', t.on, '/f']);
  saveBackup(data);
  return r.ok ? `✔ ${t.nome} aplicado.` : `Falha ao aplicar ${t.nome}. Execute como administrador.`;
}

async function undoTweak(t) {
  const data = loadBackup();
  const orig = (data.tweaks || {})[t.id];
  if (!orig) return `${t.nome} já está no padrão.`;
  if (orig.existe === false) {
    await exec('reg', ['delete', t.key, '/v', t.val, '/f']);
  } else {
    const dado = orig.type === 'REG_DWORD' && orig.data.startsWith('0x') ? String(parseInt(orig.data, 16)) : orig.data;
    await exec('reg', ['add', t.key, '/v', t.val, '/t', orig.type, '/d', dado, '/f']);
  }
  delete data.tweaks[t.id];
  saveBackup(data);
  return `↩ ${t.nome} desfeito.`;
}

// ----- serviços -----
async function startType(nome) {
  const r = await exec('sc', ['qc', nome]);
  const m = r.out.match(/START_TYPE\s*:\s*(\d+)/);
  return m ? Number(m[1]) : null;
}

async function disableService(nome) {
  const data = loadBackup();
  data.servicos = data.servicos || {};
  if (!(nome in data.servicos)) {
    const t = await startType(nome);
    if (t === null) return `${nome}: não encontrado neste PC.`;
    data.servicos[nome] = t;
  }
  await exec('sc', ['stop', nome]);
  const r = await exec('sc', ['config', nome, 'start=', 'disabled']);
  saveBackup(data);
  return r.ok ? `✔ Serviço ${nome} desativado.` : `Falha em ${nome}. Execute como administrador.`;
}

async function restoreService(nome) {
  const data = loadBackup();
  const tipo = (data.servicos || {})[nome];
  if (tipo === undefined) return `${nome} não foi alterado pelo app.`;
  const nomes = { 2: 'auto', 3: 'demand', 4: 'disabled' };
  await exec('sc', ['config', nome, 'start=', nomes[tipo] || 'demand']);
  delete data.servicos[nome];
  saveBackup(data);
  return `↩ Serviço ${nome} restaurado.`;
}

// ----- inicialização -----
async function listStartup() {
  const itens = [];
  for (const key of RUN_KEYS) {
    const r = await exec('reg', ['query', key]);
    for (const linha of r.out.split(/\r?\n/)) {
      const m = linha.trim().match(/^(\S+)\s+REG_\w+\s+(.*)$/);
      if (m) itens.push({ key, nome: m[1], valor: m[2] });
    }
  }
  return itens;
}

async function disableStartup(itens) {
  const data = loadBackup();
  data.inicializacao = data.inicializacao || [];
  for (const it of itens) {
    data.inicializacao.push(it);
    await exec('reg', ['delete', it.key, '/v', it.nome, '/f']);
  }
  saveBackup(data);
  return `✔ ${itens.length} item(ns) removido(s) da inicialização.`;
}

async function restoreStartup() {
  const data = loadBackup();
  const lista = data.inicializacao || [];
  for (const it of lista) {
    await exec('reg', ['add', it.key, '/v', it.nome, '/t', 'REG_SZ', '/d', it.valor, '/f']);
  }
  data.inicializacao = [];
  saveBackup(data);
  return `↩ ${lista.length} item(ns) restaurado(s).`;
}

// ----- ações gerais -----
const ACOES = {
  temp: async () => {
    await ps('Remove-Item -Path "$env:TEMP\\*","C:\\Windows\\Temp\\*" -Recurse -Force -ErrorAction SilentlyContinue');
    return '✔ Arquivos temporários limpos.';
  },
  lixeira: async () => {
    await ps('Clear-RecycleBin -Force -ErrorAction SilentlyContinue');
    return '✔ Lixeira esvaziada.';
  },
  dns: async () => {
    await exec('ipconfig', ['/flushdns']);
    return '✔ Cache DNS limpo.';
  },
  ram: async () => {
    const script = `
$sig = '[DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr hProcess);'
Add-Type -MemberDefinition $sig -Name Psapi -Namespace OtimizadorPC
Get-Process | ForEach-Object { try { [OtimizadorPC.Psapi]::EmptyWorkingSet($_.Handle) | Out-Null } catch {} }`;
    await ps(script);
    return '✔ Memória RAM liberada nos processos.';
  },
  planoAlto: async () => {
    let r = await exec('powercfg', ['/setactive', HIGH_PERF]);
    if (!r.ok) {
      await exec('powercfg', ['-duplicatescheme', HIGH_PERF]);
      r = await exec('powercfg', ['/setactive', HIGH_PERF]);
    }
    return r.ok ? '✔ Plano Alto desempenho ativado.' : 'Plano indisponível neste PC.';
  },
  planoEquilibrado: async () => {
    const r = await exec('powercfg', ['/setactive', BALANCED]);
    return r.ok ? '✔ Plano Equilibrado ativado.' : 'Plano indisponível.';
  },
  ponto: async () => {
    const r = await ps('Checkpoint-Computer -Description "OtimizadorPC" -RestorePointType "MODIFY_SETTINGS"');
    return r.ok ? '✔ Ponto de restauração criado.' : 'Ponto não criado (o Windows limita a um por dia).';
  },
  matarProcesso: async (pid) => {
    const r = await ps(`Stop-Process -Id ${Number(pid)} -Force`);
    return r.ok ? '✔ Processo encerrado.' : 'Não foi possível encerrar o processo.';
  },
  desfazerAjustes: async () => {
    for (const t of TWEAKS) await undoTweak(t);
    return '↩ Todos os ajustes foram desfeitos.';
  },
  aplicarAjustes: async () => {
    for (const t of TWEAKS) await setTweak(t);
    return '✔ Todos os ajustes aplicados.';
  },
  boost: async (opcoes) => {
    const saidas = [];
    if (opcoes.ponto) saidas.push(await ACOES.ponto());
    if (opcoes.temp) saidas.push(await ACOES.temp());
    if (opcoes.lixeira) saidas.push(await ACOES.lixeira());
    if (opcoes.ram) saidas.push(await ACOES.ram());
    if (opcoes.dns) saidas.push(await ACOES.dns());
    if (opcoes.plano) saidas.push(await ACOES.planoAlto());
    if (opcoes.ajustes) saidas.push(await ACOES.aplicarAjustes());
    if (opcoes.servicos) for (const s of SERVICOS) saidas.push(await disableService(s.id));
    return saidas.join('\n') + '\n⚡ Boost finalizado.';
  },
};

async function run(id, arg) {
  if (id === 'tweak:on') return setTweak(TWEAKS.find((t) => t.id === arg));
  if (id === 'tweak:off') return undoTweak(TWEAKS.find((t) => t.id === arg));
  if (id === 'svc:on') return disableService(arg);
  if (id === 'svc:off') return restoreService(arg);
  if (id === 'startup:list') return listStartup();
  if (id === 'startup:off') return disableStartup(arg);
  if (id === 'startup:restore') return restoreStartup();
  if (ACOES[id]) return ACOES[id](arg);
  return 'Ação desconhecida.';
}

function catalog() {
  return { tweaks: TWEAKS.map(({ id, nome, desc }) => ({ id, nome, desc })), servicos: SERVICOS };
}

module.exports = { run, catalog };
