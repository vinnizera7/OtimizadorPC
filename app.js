const $ = (id) => document.getElementById(id);
const CIRC = 2 * Math.PI * 118; // circunferência do anel de pontuação
const fmtUptime = (s) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}min`;
const orDash = (v, suf = '') => (v === null || v === undefined ? '—' : `${v}${suf}`);

const BOOST_OPCOES = [
  ['ponto', 'Ponto de restauração'], ['temp', 'Limpar temporários'], ['lixeira', 'Esvaziar lixeira'],
  ['ram', 'Liberar RAM'], ['dns', 'Limpar DNS'], ['plano', 'Plano Alto desempenho'],
  ['ajustes', 'Aplicar ajustes'], ['servicos', 'Desativar serviços inúteis'],
];

function log(msg) {
  const el = $('log');
  el.textContent += (el.textContent ? '\n' : '') + msg;
  el.scrollTop = el.scrollHeight;
}

// ---------- painel em tempo real ----------
async function atualizarStats() {
  try {
    const s = await window.api.getStats();
    $('score').textContent = s.score;
    $('score-ring').style.strokeDashoffset = CIRC * (1 - s.score / 100);
    $('score-badge').textContent = s.score >= 85 ? 'OTIMIZADO' : s.score >= 60 ? 'ATENÇÃO' : 'PESADO';

    $('cpu-nome').textContent = s.cpu.nome;
    $('cpu-sub').textContent = `${s.cpu.nucleos} núcleos · ${s.cpu.threads} threads · ${orDash(s.cpu.velocidadeGHz, ' GHz')}`;
    $('cpu-carga').textContent = `${s.cpu.carga}%`;
    $('cpu-temp').textContent = orDash(s.cpu.temp, '°');

    $('ram-pct').textContent = s.ram.pct;
    $('ram-em-uso').textContent = `${s.ram.emUsoGB} GB`;
    $('ram-total').textContent = `${s.ram.totalGB} GB`;
    $('ram-bar').style.width = `${s.ram.pct}%`;

    $('gpu-nome').textContent = s.gpu.nome;
    $('gpu-uso').textContent = orDash(s.gpu.uso, '%');
    $('gpu-temp').textContent = orDash(s.gpu.temp, '°');
    $('gpu-clock').textContent = orDash(s.gpu.clockMHz);
    $('gpu-vram').textContent = orDash(s.gpu.vramGB, ' GB');

    $('disco-nome').textContent = s.disco.nome;
    $('disco-pct').textContent = s.disco.pct;
    $('disco-livre').textContent = s.disco.livreGB;
    $('disco-total').textContent = s.disco.totalGB;
    $('disco-bar').style.width = `${s.disco.pct}%`;

    $('uptime-side').textContent = `Ligado há ${fmtUptime(s.uptimeSec)}`;
    window._processos = s.processos;
  } catch (e) {
    log(`Erro ao ler dados: ${e.message}`);
  }
}

// ---------- navegação ----------
const TITULOS = {
  painel: 'PAINEL', limpeza: 'LIMPEZA', memoria: 'MEMÓRIA & PROCESSOS',
  energia: 'ENERGIA', ajustes: 'AJUSTES', servicos: 'SERVIÇOS', inicializacao: 'INICIALIZAÇÃO',
};
document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.page)));

function mostrar(page) {
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
  $('crumb').textContent = TITULOS[page];
  if (page === 'memoria') carregarProcessos();
  if (page === 'ajustes') carregarAjustes();
  if (page === 'servicos') carregarServicos();
  if (page === 'inicializacao') carregarInicializacao();
}

// ---------- ações ----------
async function acao(id, arg) {
  log('Executando…');
  try {
    const r = await window.api.run(id, arg);
    if (typeof r === 'string') log(r);
  } catch (e) {
    log(`Erro: ${e.message}`);
  }
  return true;
}

document.querySelectorAll('[data-act]').forEach((b) =>
  b.addEventListener('click', () => acao(b.dataset.act)));
$('btn-ram').addEventListener('click', () => acao('ram'));

// Boost com checkboxes
const boostWrap = $('boost-opts');
BOOST_OPCOES.forEach(([id, nome]) => {
  const l = document.createElement('label');
  l.innerHTML = `<input type="checkbox" value="${id}" checked /> ${nome}`;
  boostWrap.appendChild(l);
});
$('btn-boost').addEventListener('click', async () => {
  const sel = {};
  boostWrap.querySelectorAll('input').forEach((i) => (sel[i.value] = i.checked));
  log('⚡ Boost iniciado… isso pode levar alguns segundos.');
  const r = await window.api.run('boost', sel);
  log(r);
  atualizarStats();
});

// Memória: lista de processos
async function carregarProcessos() {
  await atualizarStats();
  const lista = $('proc-list');
  lista.innerHTML = '';
  const top = [...(window._processos || [])]
    .sort((a, b) => b.memRss - a.memRss)
    .slice(0, 20);
  top.forEach((p) => {
    const mb = (p.memRss / 1024).toFixed(0);
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div><b>${p.name}</b><small>PID ${p.pid} · ${mb} MB</small></div>
      <button class="btn-danger">Encerrar</button>`;
    row.querySelector('button').addEventListener('click', () => {
      if (confirm(`Encerrar ${p.name}? Dados não salvos serão perdidos.`)) {
        acao('matarProcesso', p.pid).then(() => setTimeout(carregarProcessos, 800));
      }
    });
    lista.appendChild(row);
  });
}
$('btn-procs').addEventListener('click', carregarProcessos);

// Ajustes
async function carregarAjustes() {
  const cat = await window.api.getCatalog();
  const lista = $('tweak-list');
  lista.innerHTML = '';
  cat.tweaks.forEach((t) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div><b>${t.nome}</b><small>${t.desc}</small></div>
      <label><input type="checkbox" /> <span class="tiny">ativar</span></label>`;
    const cb = row.querySelector('input');
    cb.addEventListener('change', () => acao(cb.checked ? 'tweak:on' : 'tweak:off', t.id));
    lista.appendChild(row);
  });
}
$('btn-undo-all').addEventListener('click', () => acao('desfazerAjustes').then(carregarAjustes));

// Serviços
async function carregarServicos() {
  const cat = await window.api.getCatalog();
  const lista = $('svc-list');
  lista.innerHTML = '';
  cat.servicos.forEach((s) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div><b>${s.nome}</b><small>Serviço: ${s.id}</small></div>
      <label><input type="checkbox" /> <span class="tiny">desativar</span></label>`;
    const cb = row.querySelector('input');
    cb.addEventListener('change', () => acao(cb.checked ? 'svc:on' : 'svc:off', s.id));
    lista.appendChild(row);
  });
}

// Inicialização
let itensInit = [];
async function carregarInicializacao() {
  itensInit = await window.api.run('startup:list');
  const lista = $('init-list');
  lista.innerHTML = '';
  if (!itensInit.length) {
    lista.innerHTML = '<div class="tiny">Nenhum programa de inicialização encontrado.</div>';
    return;
  }
  itensInit.forEach((it, i) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<label><input type="checkbox" data-i="${i}" />
      <div><b>${it.nome}</b><small>${it.key.startsWith('HKCU') ? 'Usuário' : 'Todos os usuários'}</small></div></label>`;
    lista.appendChild(row);
  });
}
$('btn-init-refresh').addEventListener('click', carregarInicializacao);
$('btn-init-restore').addEventListener('click', () => acao('startup:restore').then(carregarInicializacao));
$('btn-init-off').addEventListener('click', () => {
  const marcados = [...document.querySelectorAll('#init-list input:checked')]
    .map((cb) => itensInit[Number(cb.dataset.i)]);
  if (!marcados.length) return log('Selecione ao menos um item.');
  if (!confirm('Remover da inicialização os itens selecionados?')) return;
  acao('startup:off', marcados).then(carregarInicializacao);
});

// ---------- início ----------
atualizarStats();
setInterval(atualizarStats, 2000);
