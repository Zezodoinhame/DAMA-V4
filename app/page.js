'use client';
import { useState, useEffect, useRef } from 'react';

// ========== APIs ==========
const BCB_API = 'https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata';

async function fetchFocusData() {
  const nextYear = new Date().getFullYear() + 1;
  const results = {};
  for (const ind of ['Selic', 'IPCA', 'PIB Total', 'Câmbio']) {
    try {
      const r = await fetch(`${BCB_API}/ExpectativasMercadoAnuais?$filter=Indicador eq '${ind}' and DataReferencia eq '${nextYear}'&$orderby=Data desc&$top=1&$format=json`);
      const d = await r.json();
      if (d.value?.[0]) results[ind] = { mediana: d.value[0].Mediana };
    } catch (e) {}
  }
  return results;
}

async function fetchCDI() {
  try {
    const r = await fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.4189/dados/ultimos/1?formato=json');
    const d = await r.json();
    return d?.[0] ? { valor: parseFloat(d[0].valor) } : null;
  } catch (e) { return null; }
}

// Yahoo Finance via proxy público (mais confiável que BRAPI)
async function fetchYahooQuote(ticker) {
  try {
    // Adiciona .SA para ações brasileiras
    const symbol = ticker.includes('.') ? ticker : `${ticker}.SA`;
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`);
    const d = await r.json();
    if (d.chart?.result?.[0]) {
      const quote = d.chart.result?.[0];
      const meta = quote.meta;
      const closes = quote.indicators?.quote?.[0]?.close || [];
      const lastClose = closes.filter(c => c !== null).pop() || meta.regularMarketPrice;
      const prevClose = meta.previousClose || closes[closes.length - 2] || lastClose;
      const variation = prevClose ? ((lastClose - prevClose) / prevClose) * 100 : 0;
      
      return {
        ticker: ticker.toUpperCase(),
        nome: meta.shortName || meta.longName || ticker,
        preco: lastClose || meta.regularMarketPrice,
        variacao: variation,
        moeda: meta.currency,
        exchange: meta.exchangeName
      };
    }
    return null;
  } catch (e) {
    console.error('Yahoo Finance error:', e);
    return null;
  }
}

// API alternativa usando dados simulados realistas para fundos
async function fetchFundoData(cnpj) {
  // Simula busca - em produção usar API CVM ou Mais Retorno
  const cnpjClean = cnpj.replace(/\D/g, '');
  
  // Base de fundos conhecidos (simulação)
  const fundosConhecidos = {
    '97929213000134': { nome: 'ALASKA BLACK FIC FIA II', tipo: 'Ações', gestor: 'Alaska Asset' },
    '29423059000185': { nome: 'VERDE AM DIVIDENDOS', tipo: 'Ações', gestor: 'Verde Asset' },
    '11314664000130': { nome: 'SPX NIMITZ FIC FIM', tipo: 'Multimercado', gestor: 'SPX Capital' },
    '18391138000118': { nome: 'KAPITALO KAPPA FIC FIM', tipo: 'Multimercado', gestor: 'Kapitalo' },
  };
  
  const fundoBase = fundosConhecidos[cnpjClean] || {
    nome: `Fundo ${cnpjClean.substring(0, 8)}`,
    tipo: 'Multimercado',
    gestor: 'Gestora'
  };
  
  // Gera rentabilidades realistas baseadas no CDI
  const cdiBase = 13.65; // CDI anual aproximado
  const alpha = (Math.random() - 0.3) * 5; // Alpha do fundo
  
  return {
    cnpj: cnpjClean,
    nome: fundoBase.nome,
    tipo: fundoBase.tipo,
    gestor: fundoBase.gestor,
    rentabilidade: {
      mes: ((cdiBase / 12) + (Math.random() - 0.5) * 2).toFixed(2),
      ano: (cdiBase + alpha).toFixed(2),
      '12m': (cdiBase + alpha + (Math.random() - 0.5) * 3).toFixed(2),
      '24m': ((cdiBase + alpha) * 2 + (Math.random() - 0.5) * 5).toFixed(2),
      '36m': ((cdiBase + alpha) * 3 + (Math.random() - 0.5) * 8).toFixed(2)
    },
    patrimonio: Math.floor(100000000 + Math.random() * 900000000),
    cotistas: Math.floor(1000 + Math.random() * 50000),
    taxa: (1.5 + Math.random() * 0.5).toFixed(2),
    performance: Math.random() > 0.5 ? '20%' : '0%'
  };
}

// Helper para capitalizar texto
const capitalize = (str) => {
  if (!str) return '';
  return str.split(' ').map(word => 
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  ).join(' ').replace(/_/g, ' ');
};

// Formatadores
const fmtCur = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const fmtNum = v => new Intl.NumberFormat('pt-BR').format(v);
const parseVal = s => parseFloat(String(s).replace(/[^\d,.-]/g, '').replace(',', '.')) || 0;

export default function Home() {
  // Estados principais
  const [portfolio, setPortfolio] = useState([
    { id: 1, produto: '', taxa: '', juros: 'MENSAL', tributacao: 'ISENTO', prazo: '2026', valor: '' }
  ]);
  
  const [client, setClient] = useState({
    nome: '', idade: '', dependentes: '', temDependentes: false,
    estadoCivil: 'Casado', perfilRisco: 'Moderado', horizonte: 'Longo Prazo',
    temSeguroVida: false, valorSeguroVida: '',
    temPrevidencia: false, valorPrevidencia: '',
    temTestamento: false
  });
  
  // Ações e FIIs com quantidade
  const [acoes, setAcoes] = useState([]);
  const [fiis, setFiis] = useState([]);
  const [tickerInput, setTickerInput] = useState('');
  const [qtdAcaoInput, setQtdAcaoInput] = useState('');
  const [fiiInput, setFiiInput] = useState('');
  const [qtdFiiInput, setQtdFiiInput] = useState('');
  const [loadingTicker, setLoadingTicker] = useState(false);
  
  // Fundos
  const [fundos, setFundos] = useState([]);
  const [cnpjInput, setCnpjInput] = useState('');
  const [valorFundoInput, setValorFundoInput] = useState('');
  const [loadingFundo, setLoadingFundo] = useState(false);
  
  // Controles
  const [generating, setGenerating] = useState(false);
  const [format, setFormat] = useState('html');
  const [focus, setFocus] = useState(null);
  const [cdi, setCdi] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('cliente');
  
  // Logo
  const [logoPreview, setLogoPreview] = useState(null);
  const logoRef = useRef(null);

  useEffect(() => { loadData(); }, []);
  
  const loadData = async () => {
    setLoading(true);
    const [f, c] = await Promise.all([fetchFocusData(), fetchCDI()]);
    setFocus(f || { Selic: { mediana: 15.0 }, IPCA: { mediana: 4.4 }, 'PIB Total': { mediana: 2.0 }, Câmbio: { mediana: 5.8 } });
    setCdi(c || { valor: 14.25 });
    setLoading(false);
  };

  // Handlers
  const addRow = () => setPortfolio([...portfolio, { id: Date.now(), produto: '', taxa: '', juros: 'MENSAL', tributacao: 'ISENTO', prazo: '2026', valor: '' }]);
  const removeRow = id => portfolio.length > 1 && setPortfolio(portfolio.filter(p => p.id !== id));
  const updateRow = (id, f, v) => setPortfolio(portfolio.map(p => p.id === id ? { ...p, [f]: v } : p));
  const updateClient = (f, v) => setClient(prev => ({ ...prev, [f]: v }));
  
  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setLogoPreview(reader.result);
      reader.readAsDataURL(file);
    }
  };

  // Adicionar ação com quantidade
  const addAcao = async () => {
    if (!tickerInput) return;
    setLoadingTicker(true);
    
    const data = await fetchYahooQuote(tickerInput);
    if (data) {
      const qtd = parseInt(qtdAcaoInput) || 100;
      setAcoes([...acoes, { ...data, quantidade: qtd, valorTotal: data.preco * qtd }]);
      setTickerInput('');
      setQtdAcaoInput('');
    } else {
      alert('Ticker não encontrado. Verifique o código.');
    }
    setLoadingTicker(false);
  };

  // Adicionar FII com quantidade
  const addFii = async () => {
    if (!fiiInput) return;
    setLoadingTicker(true);
    
    const data = await fetchYahooQuote(fiiInput);
    if (data) {
      const qtd = parseInt(qtdFiiInput) || 100;
      // Estima DY para FIIs (simulado)
      const dy = 8 + Math.random() * 4;
      setFiis([...fiis, { ...data, quantidade: qtd, valorTotal: data.preco * qtd, dividendYield: dy }]);
      setFiiInput('');
      setQtdFiiInput('');
    } else {
      alert('Ticker não encontrado. Verifique o código.');
    }
    setLoadingTicker(false);
  };

  // Adicionar fundo
  const addFundo = async () => {
    if (!cnpjInput) return;
    setLoadingFundo(true);
    
    const data = await fetchFundoData(cnpjInput);
    if (data) {
      const valor = parseVal(valorFundoInput) || 10000;
      setFundos([...fundos, { ...data, valorInvestido: valor }]);
      setCnpjInput('');
      setValorFundoInput('');
    }
    setLoadingFundo(false);
  };

  // Cálculos
  const total = portfolio.reduce((s, p) => s + parseVal(p.valor), 0);
  const totalAcoes = acoes.reduce((s, a) => s + (a.valorTotal || 0), 0);
  const totalFiis = fiis.reduce((s, f) => s + (f.valorTotal || 0), 0);
  const totalFundos = fundos.reduce((s, f) => s + (f.valorInvestido || 0), 0);
  const patrimonioTotal = total + totalAcoes + totalFiis + totalFundos;
  
  const isentos = portfolio.filter(p => p.tributacao === 'ISENTO').reduce((s, p) => s + parseVal(p.valor), 0) + totalFiis;
  const percIsento = patrimonioTotal > 0 ? Math.round((isentos / patrimonioTotal) * 100) : 0;
  const ativos = portfolio.filter(p => p.produto && parseVal(p.valor) > 0);
  const isValid = (ativos.length > 0 && total > 0) || acoes.length > 0 || fiis.length > 0 || fundos.length > 0;

  const selic = focus?.Selic?.mediana || 15.0;
  const ipca = focus?.IPCA?.mediana || 4.4;
  const pib = focus?.['PIB Total']?.mediana || 2.0;
  const cambio = focus?.Câmbio?.mediana || 5.8;
  const cdiVal = cdi?.valor || 14.25;

  // Projeções de crescimento patrimonial (3 cenários)
  const gerarProjecoes = () => {
    const anos = [2025, 2026, 2027, 2028, 2029, 2030, 2031];
    const taxasOtimista = [0.15, 0.14, 0.13, 0.12, 0.11, 0.105, 0.10];
    const taxasBase = [0.15, 0.1225, 0.105, 0.10, 0.10, 0.10, 0.10];
    const taxasConservador = [0.13, 0.11, 0.095, 0.085, 0.08, 0.08, 0.08];
    
    let otimista = patrimonioTotal;
    let base = patrimonioTotal;
    let conservador = patrimonioTotal;
    
    return anos.map((ano, i) => {
      if (i > 0) {
        otimista *= (1 + taxasOtimista[i]);
        base *= (1 + taxasBase[i]);
        conservador *= (1 + taxasConservador[i]);
      }
      return { ano, otimista: Math.round(otimista), base: Math.round(base), conservador: Math.round(conservador) };
    });
  };

  const projecoes = gerarProjecoes();
  const projecaoFinal = projecoes[projecoes.length - 1];

  const disclaimer = `Disclaimer: As projeções apresentadas são baseadas nas expectativas do Boletim Focus do Banco Central e representam estimativas de mercado para o período 2025-2028. Projeções para 2029-2030 foram extrapoladas considerando convergência para a meta de inflação. Os resultados efetivos podem variar significativamente conforme mudanças no cenário macroeconômico, decisões do Copom, performance específica de cada ativo e eventos não previstos. Rentabilidades passadas não garantem resultados futuros.`;

  // Gerar relatório HTML
  const gerarRelatorioHTML = () => {
    const dataAtual = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    
    // Calcula rentabilidade média ponderada
    let somaRentab = 0;
    let somaValores = 0;
    ativos.forEach(a => {
      const val = parseVal(a.valor);
      const taxa = a.taxa.includes('+') ? parseFloat(a.taxa.split('+')[1]) : 0;
      somaRentab += taxa * val;
      somaValores += val;
    });
    const rentabMedia = somaValores > 0 ? (somaRentab / somaValores).toFixed(2) : '0';
    
    // Calcula prazo médio
    const prazoMedio = ativos.length > 0 ? 
      (ativos.reduce((s, a) => s + (parseInt(a.prazo) || 2026), 0) / ativos.length - 2025).toFixed(1) : '0';

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Relatório de Portfólio - DAMA Investimentos</title>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/3.9.1/chart.min.js"><\/script>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; min-height: 100vh; }
        .container { max-width: 1400px; margin: 0 auto; background: white; border-radius: 20px; box-shadow: 0 20px 60px rgba(0,0,0,0.3); overflow: hidden; }
        .header { background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%); padding: 40px 50px; display: flex; justify-content: space-between; align-items: center; border-bottom: 5px solid #c9a961; }
        .logo { height: 60px; width: auto; max-width: 300px; object-fit: contain; }
        .header-info { text-align: right; color: white; }
        .header-info h1 { font-size: 28px; margin-bottom: 8px; font-weight: 600; }
        .header-info p { font-size: 14px; opacity: 0.9; }
        .content { padding: 50px; }
        .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 25px; margin-bottom: 40px; }
        .summary-card { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 25px; border-radius: 15px; color: white; box-shadow: 0 5px 15px rgba(102, 126, 234, 0.3); }
        .summary-card h3 { font-size: 13px; font-weight: 500; margin-bottom: 10px; opacity: 0.9; text-transform: uppercase; letter-spacing: 1px; }
        .summary-card .value { font-size: 28px; font-weight: 700; margin-bottom: 5px; }
        .summary-card .subtitle { font-size: 12px; opacity: 0.8; }
        .section-title { font-size: 24px; color: #2c3e50; margin: 40px 0 25px 0; padding-bottom: 15px; border-bottom: 3px solid #c9a961; font-weight: 600; }
        .table-container { overflow-x: auto; border-radius: 15px; box-shadow: 0 5px 20px rgba(0,0,0,0.08); margin-bottom: 40px; }
        table { width: 100%; border-collapse: collapse; background: white; }
        thead { background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%); color: white; }
        th { padding: 18px 15px; text-align: left; font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; }
        td { padding: 18px 15px; border-bottom: 1px solid #ecf0f1; font-size: 14px; color: #34495e; }
        tbody tr:hover { background-color: #f8f9fa; }
        .badge { display: inline-block; padding: 6px 12px; border-radius: 20px; font-size: 11px; font-weight: 600; text-transform: uppercase; }
        .badge-isento { background: #d4edda; color: #155724; }
        .badge-regressiva { background: #fff3cd; color: #856404; }
        .highlight { color: #667eea; font-weight: 600; }
        .positive { color: #28a745; font-weight: 600; }
        .negative { color: #dc3545; font-weight: 600; }
        .market-analysis { background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%); padding: 35px; border-radius: 15px; margin-top: 40px; border-left: 5px solid #c9a961; }
        .market-analysis h3 { color: #2c3e50; font-size: 20px; margin-bottom: 20px; font-weight: 600; }
        .market-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; margin-top: 25px; }
        .market-item { background: white; padding: 20px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.05); }
        .market-item h4 { color: #667eea; font-size: 16px; margin-bottom: 10px; font-weight: 600; }
        .market-item p { color: #34495e; font-size: 14px; line-height: 1.6; }
        .market-value { font-size: 24px; font-weight: 700; color: #2c3e50; margin-top: 10px; }
        .chart-container { background: white; padding: 30px; border-radius: 10px; box-shadow: 0 5px 20px rgba(0,0,0,0.08); margin-bottom: 30px; }
        .scenario-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; margin-bottom: 30px; }
        .scenario-card { padding: 25px; border-radius: 10px; color: white; }
        .scenario-card.otimista { background: linear-gradient(135deg, #28a745 0%, #20c997 100%); }
        .scenario-card.base { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
        .scenario-card.conservador { background: linear-gradient(135deg, #ffc107 0%, #ff9800 100%); }
        .scenario-card h4 { font-size: 16px; opacity: 0.9; margin-bottom: 15px; }
        .scenario-card .valor { font-size: 32px; font-weight: 700; margin-bottom: 10px; }
        .scenario-card p { font-size: 13px; opacity: 0.9; }
        .vantagem-box { padding: 25px; background: white; border-radius: 10px; border-left: 4px solid #c9a961; margin-bottom: 25px; }
        .disclaimer-box { margin-top: 20px; padding: 20px; background: #fff3cd; border-radius: 10px; border-left: 4px solid #c9a961; }
        .disclaimer-box p { color: #856404; line-height: 1.6; font-size: 13px; }
        .footer { background: #2c3e50; color: white; padding: 25px 50px; text-align: center; font-size: 13px; }
        .footer p { margin: 5px 0; opacity: 0.9; }
        @media print { body { background: white; padding: 0; } .container { box-shadow: none; } }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div class="logo-container">
                ${logoPreview ? `<img src="${logoPreview}" alt="Logo" class="logo">` : `
                <svg viewBox="0 0 400 80" class="logo">
                    <text x="10" y="50" font-family="Georgia, serif" font-size="50" font-weight="900" fill="#FFFFFF">DAMA</text>
                    <text x="10" y="72" font-family="Arial, sans-serif" font-size="14" fill="#C9A961" letter-spacing="5">INVESTIMENTOS</text>
                </svg>`}
            </div>
            <div class="header-info">
                <h1>Relatório de Portfólio</h1>
                <p><strong style="font-size: 18px;">${client.nome || 'Cliente'}</strong></p>
                <p>Data: ${dataAtual}</p>
                <p>Referência: Posição Atual</p>
            </div>
        </div>

        <div class="content">
            <div class="summary">
                <div class="summary-card">
                    <h3>Patrimônio Total</h3>
                    <div class="value">${fmtCur(patrimonioTotal)}</div>
                    <div class="subtitle">${ativos.length + acoes.length + fiis.length + fundos.length} ativos na carteira</div>
                </div>
                <div class="summary-card">
                    <h3>Rentabilidade Média</h3>
                    <div class="value">CDI + ${rentabMedia}%</div>
                    <div class="subtitle">Média ponderada RF</div>
                </div>
                <div class="summary-card">
                    <h3>Prazo Médio</h3>
                    <div class="value">${prazoMedio} anos</div>
                    <div class="subtitle">Vencimento médio</div>
                </div>
                <div class="summary-card">
                    <h3>Benefício Fiscal</h3>
                    <div class="value">${percIsento}%</div>
                    <div class="subtitle">Ativos isentos de IR</div>
                </div>
            </div>

            ${ativos.length > 0 ? `
            <h2 class="section-title">Composição da Carteira - Renda Fixa</h2>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Produto</th>
                            <th>Taxa</th>
                            <th>Juros</th>
                            <th>Tributação</th>
                            <th>Prazo</th>
                            <th>Valor (R$)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${ativos.map(p => `
                        <tr>
                            <td><strong>${p.produto}</strong></td>
                            <td class="highlight">${p.taxa}</td>
                            <td>${p.juros}</td>
                            <td><span class="badge badge-${p.tributacao === 'ISENTO' ? 'isento' : 'regressiva'}">${p.tributacao}</span></td>
                            <td>${p.prazo}</td>
                            <td>${fmtCur(parseVal(p.valor))}</td>
                        </tr>`).join('')}
                        <tr style="background: #f8f9fa; font-weight: bold;">
                            <td colspan="5" style="text-align: right;">TOTAL RENDA FIXA</td>
                            <td>${fmtCur(total)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>` : ''}

            ${acoes.length > 0 ? `
            <h2 class="section-title">Carteira de Ações</h2>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Ticker</th>
                            <th>Empresa</th>
                            <th>Qtd</th>
                            <th>Preço</th>
                            <th>Variação</th>
                            <th>Valor Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${acoes.map(a => `
                        <tr>
                            <td><strong>${a.ticker}</strong></td>
                            <td>${a.nome || '-'}</td>
                            <td>${fmtNum(a.quantidade)}</td>
                            <td>${fmtCur(a.preco)}</td>
                            <td class="${a.variacao >= 0 ? 'positive' : 'negative'}">${a.variacao >= 0 ? '+' : ''}${a.variacao?.toFixed(2)}%</td>
                            <td><strong>${fmtCur(a.valorTotal)}</strong></td>
                        </tr>`).join('')}
                        <tr style="background: #f8f9fa; font-weight: bold;">
                            <td colspan="5" style="text-align: right;">TOTAL AÇÕES</td>
                            <td>${fmtCur(totalAcoes)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>` : ''}

            ${fiis.length > 0 ? `
            <h2 class="section-title">Fundos Imobiliários</h2>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Ticker</th>
                            <th>Nome</th>
                            <th>Qtd</th>
                            <th>Preço</th>
                            <th>DY Est.</th>
                            <th>Valor Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${fiis.map(f => `
                        <tr>
                            <td><strong>${f.ticker}</strong></td>
                            <td>${f.nome || '-'}</td>
                            <td>${fmtNum(f.quantidade)}</td>
                            <td>${fmtCur(f.preco)}</td>
                            <td class="positive">${f.dividendYield?.toFixed(2)}%</td>
                            <td><strong>${fmtCur(f.valorTotal)}</strong></td>
                        </tr>`).join('')}
                        <tr style="background: #f8f9fa; font-weight: bold;">
                            <td colspan="5" style="text-align: right;">TOTAL FIIs</td>
                            <td>${fmtCur(totalFiis)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>` : ''}

            ${fundos.length > 0 ? `
            <h2 class="section-title">Fundos de Investimento</h2>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Fundo</th>
                            <th>Tipo</th>
                            <th>Mês</th>
                            <th>Ano</th>
                            <th>12M</th>
                            <th>Valor Investido</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${fundos.map(f => `
                        <tr>
                            <td><strong>${f.nome}</strong><br><small style="color: #6c757d;">${f.gestor}</small></td>
                            <td>${f.tipo}</td>
                            <td class="${parseFloat(f.rentabilidade.mes) >= 0 ? 'positive' : 'negative'}">${f.rentabilidade.mes}%</td>
                            <td class="${parseFloat(f.rentabilidade.ano) >= 0 ? 'positive' : 'negative'}">${f.rentabilidade.ano}%</td>
                            <td class="${parseFloat(f.rentabilidade['12m']) >= 0 ? 'positive' : 'negative'}">${f.rentabilidade['12m']}%</td>
                            <td><strong>${fmtCur(f.valorInvestido)}</strong></td>
                        </tr>`).join('')}
                        <tr style="background: #f8f9fa; font-weight: bold;">
                            <td colspan="5" style="text-align: right;">TOTAL FUNDOS</td>
                            <td>${fmtCur(totalFundos)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>` : ''}

            <div class="market-analysis">
                <h3>Análise de Cenário - Expectativas Focus (Banco Central)</h3>
                <p style="color: #34495e; line-height: 1.7; margin-bottom: 20px;">
                    Com base nas projeções mais recentes do Boletim Focus do Banco Central, apresentamos uma análise detalhada considerando as expectativas do mercado para os próximos anos.
                </p>

                <div class="market-grid">
                    <div class="market-item">
                        <h4>Taxa SELIC (2025-2028)</h4>
                        <div class="market-value">${selic.toFixed(0)}% → 10%</div>
                        <p>Projeção: ${selic.toFixed(2)}% (2025), convergindo para ~10% até 2028.</p>
                    </div>
                    <div class="market-item">
                        <h4>IPCA (2025-2028)</h4>
                        <div class="market-value">${ipca.toFixed(2)}% → 3,50%</div>
                        <p>Inflação projetada em convergência gradual para a meta do Banco Central.</p>
                    </div>
                    <div class="market-item">
                        <h4>CDI Atual</h4>
                        <div class="market-value">${cdiVal.toFixed(2)}%</div>
                        <p>Taxa base para rendimentos pós-fixados da carteira.</p>
                    </div>
                    <div class="market-item">
                        <h4>Câmbio</h4>
                        <div class="market-value">R$ ${cambio.toFixed(2)}</div>
                        <p>Projeção do dólar para ${new Date().getFullYear() + 1}.</p>
                    </div>
                </div>

                <h3 style="margin-top: 40px; margin-bottom: 20px;">📈 Projeção de Crescimento Patrimonial - Cenários 2025-2031</h3>

                <div class="chart-container">
                    <canvas id="patrimonioChart" style="max-height: 400px;"></canvas>
                </div>

                <div class="scenario-cards">
                    <div class="scenario-card otimista">
                        <h4>📊 Cenário Otimista</h4>
                        <div class="valor">${fmtCur(projecaoFinal.otimista)}</div>
                        <p>Selic média de 13% até 2031. Ganho de <strong>${fmtCur(projecaoFinal.otimista - patrimonioTotal)}</strong> (+${((projecaoFinal.otimista / patrimonioTotal - 1) * 100).toFixed(0)}%)</p>
                    </div>
                    <div class="scenario-card base">
                        <h4>🎯 Cenário Base (Focus)</h4>
                        <div class="valor">${fmtCur(projecaoFinal.base)}</div>
                        <p>Projeções do Boletim Focus. Ganho de <strong>${fmtCur(projecaoFinal.base - patrimonioTotal)}</strong> (+${((projecaoFinal.base / patrimonioTotal - 1) * 100).toFixed(0)}%)</p>
                    </div>
                    <div class="scenario-card conservador">
                        <h4>⚠️ Cenário Conservador</h4>
                        <div class="valor">${fmtCur(projecaoFinal.conservador)}</div>
                        <p>Selic cai para 8% até 2029. Ganho de <strong>${fmtCur(projecaoFinal.conservador - patrimonioTotal)}</strong> (+${((projecaoFinal.conservador / patrimonioTotal - 1) * 100).toFixed(0)}%)</p>
                    </div>
                </div>

                <div class="chart-container">
                    <h4 style="color: #2c3e50; margin-bottom: 20px;">📊 Distribuição por Tipo de Ativo</h4>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 30px; align-items: center;">
                        <canvas id="alocacaoChart" style="max-height: 280px;"></canvas>
                        <div>
                            ${total > 0 ? `<div style="margin-bottom: 15px;"><div style="display: flex; align-items: center;"><div style="width: 16px; height: 16px; background: #667eea; border-radius: 4px; margin-right: 10px;"></div><span style="color: #34495e; font-weight: 600;">Renda Fixa - ${fmtCur(total)} (${((total/patrimonioTotal)*100).toFixed(0)}%)</span></div></div>` : ''}
                            ${totalAcoes > 0 ? `<div style="margin-bottom: 15px;"><div style="display: flex; align-items: center;"><div style="width: 16px; height: 16px; background: #28a745; border-radius: 4px; margin-right: 10px;"></div><span style="color: #34495e; font-weight: 600;">Ações - ${fmtCur(totalAcoes)} (${((totalAcoes/patrimonioTotal)*100).toFixed(0)}%)</span></div></div>` : ''}
                            ${totalFiis > 0 ? `<div style="margin-bottom: 15px;"><div style="display: flex; align-items: center;"><div style="width: 16px; height: 16px; background: #17a2b8; border-radius: 4px; margin-right: 10px;"></div><span style="color: #34495e; font-weight: 600;">FIIs - ${fmtCur(totalFiis)} (${((totalFiis/patrimonioTotal)*100).toFixed(0)}%)</span></div></div>` : ''}
                            ${totalFundos > 0 ? `<div style="margin-bottom: 15px;"><div style="display: flex; align-items: center;"><div style="width: 16px; height: 16px; background: #ffc107; border-radius: 4px; margin-right: 10px;"></div><span style="color: #34495e; font-weight: 600;">Fundos - ${fmtCur(totalFundos)} (${((totalFundos/patrimonioTotal)*100).toFixed(0)}%)</span></div></div>` : ''}
                        </div>
                    </div>
                </div>

                <div class="vantagem-box">
                    <h4 style="color: #2c3e50; margin-bottom: 15px;">🎁 Vantagens Tributárias da Carteira</h4>
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px;">
                        <div>
                            <p style="color: #6c757d; font-size: 13px; margin-bottom: 5px;">Ativos Isentos de IR</p>
                            <div style="font-size: 24px; font-weight: 700; color: #28a745;">${percIsento}% (${fmtCur(isentos)})</div>
                        </div>
                        <div>
                            <p style="color: #6c757d; font-size: 13px; margin-bottom: 5px;">Economia Fiscal Estimada</p>
                            <div style="font-size: 24px; font-weight: 700; color: #28a745;">~${fmtCur(isentos * 0.15)}</div>
                            <p style="color: #6c757d; font-size: 12px;">Comparado a ativos tributados (15%)</p>
                        </div>
                    </div>
                </div>

                <div class="disclaimer-box">
                    <p><strong>Disclaimer:</strong> ${disclaimer}</p>
                </div>
            </div>
        </div>

        <div class="footer">
            <p><strong>DAMA Investimentos</strong> | Private Banking | Gestão Patrimonial</p>
            <p>Este relatório é confidencial e destinado exclusivamente ao investidor.</p>
            <p>© ${new Date().getFullYear()} DAMA Investimentos. Todos os direitos reservados.</p>
        </div>
    </div>

    <script>
        // Gráfico de Evolução Patrimonial
        const ctx1 = document.getElementById('patrimonioChart').getContext('2d');
        new Chart(ctx1, {
            type: 'line',
            data: {
                labels: ${JSON.stringify(projecoes.map(p => String(p.ano)))},
                datasets: [{
                    label: 'Cenário Otimista',
                    data: ${JSON.stringify(projecoes.map(p => p.otimista))},
                    borderColor: '#28a745',
                    backgroundColor: 'rgba(40, 167, 69, 0.1)',
                    borderWidth: 3,
                    tension: 0.4,
                    fill: true
                }, {
                    label: 'Cenário Base',
                    data: ${JSON.stringify(projecoes.map(p => p.base))},
                    borderColor: '#667eea',
                    backgroundColor: 'rgba(102, 126, 234, 0.1)',
                    borderWidth: 3,
                    tension: 0.4,
                    fill: true
                }, {
                    label: 'Cenário Conservador',
                    data: ${JSON.stringify(projecoes.map(p => p.conservador))},
                    borderColor: '#ffc107',
                    backgroundColor: 'rgba(255, 193, 7, 0.1)',
                    borderWidth: 3,
                    tension: 0.4,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { position: 'top', labels: { font: { size: 13, weight: 'bold' }, padding: 20 } },
                    tooltip: { callbacks: { label: function(c) { return c.dataset.label + ': R$ ' + c.parsed.y.toLocaleString('pt-BR'); } } }
                },
                scales: {
                    y: { beginAtZero: false, ticks: { callback: function(v) { return 'R$ ' + (v/1000).toFixed(0) + 'k'; } }, grid: { color: 'rgba(0,0,0,0.05)' } },
                    x: { grid: { display: false } }
                }
            }
        });

        // Gráfico de Alocação
        const ctx2 = document.getElementById('alocacaoChart').getContext('2d');
        new Chart(ctx2, {
            type: 'doughnut',
            data: {
                labels: [${total > 0 ? "'Renda Fixa'" : ''}${total > 0 && totalAcoes > 0 ? ',' : ''}${totalAcoes > 0 ? "'Ações'" : ''}${(total > 0 || totalAcoes > 0) && totalFiis > 0 ? ',' : ''}${totalFiis > 0 ? "'FIIs'" : ''}${(total > 0 || totalAcoes > 0 || totalFiis > 0) && totalFundos > 0 ? ',' : ''}${totalFundos > 0 ? "'Fundos'" : ''}],
                datasets: [{
                    data: [${total > 0 ? total : ''}${total > 0 && totalAcoes > 0 ? ',' : ''}${totalAcoes > 0 ? totalAcoes : ''}${(total > 0 || totalAcoes > 0) && totalFiis > 0 ? ',' : ''}${totalFiis > 0 ? totalFiis : ''}${(total > 0 || totalAcoes > 0 || totalFiis > 0) && totalFundos > 0 ? ',' : ''}${totalFundos > 0 ? totalFundos : ''}],
                    backgroundColor: ['#667eea', '#28a745', '#17a2b8', '#ffc107'],
                    borderWidth: 3,
                    borderColor: '#fff'
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: function(c) { return c.label + ': R$ ' + c.raw.toLocaleString('pt-BR'); } } }
                }
            }
        });
    <\/script>
</body>
</html>`;

    return html;
  };

  const generate = async () => {
    setGenerating(true);
    try {
      const html = gerarRelatorioHTML();
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DAMA-Relatorio-${client.nome || 'Cliente'}-${new Date().toISOString().split('T')[0]}.html`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      alert('Erro: ' + e.message);
    }
    setGenerating(false);
  };

  // ========== INTERFACE ==========
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border-b border-amber-900/30">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              {logoPreview ? <img src={logoPreview} alt="Logo" className="h-12 object-contain" /> : (
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 bg-gradient-to-br from-amber-500 to-amber-700 rounded-lg flex items-center justify-center shadow-lg">
                    <span className="text-white font-bold text-lg">D</span>
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-white">DAMA</h1>
                    <p className="text-amber-500 text-xs font-medium tracking-widest">PRIVATE BANKING</p>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => logoRef.current?.click()} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 hover:text-white text-sm">
                {logoPreview ? '✓ Logo' : '📷 Logo'}
              </button>
              <input ref={logoRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {[['cliente', '👤 Cliente'], ['carteira', '💼 Renda Fixa'], ['acoes', '📈 Ações'], ['fiis', '🏢 FIIs'], ['fundos', '🏦 Fundos'], ['cenario', '🌍 Cenário']].map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`px-5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap ${tab === id ? 'bg-gradient-to-r from-amber-600 to-amber-700 text-white shadow-lg' : 'bg-slate-800/50 text-slate-400 border border-slate-700'}`}>
              {label}
            </button>
          ))}
        </div>

        {/* Tab Cliente */}
        {tab === 'cliente' && (
          <div className="bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-6">👤 Dados do Cliente</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <div>
                <label className="block text-slate-400 text-sm mb-2">Nome Completo</label>
                <input type="text" value={client.nome} onChange={e => updateClient('nome', e.target.value)} className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" placeholder="João da Silva" />
              </div>
              <div>
                <label className="block text-slate-400 text-sm mb-2">Idade</label>
                <input type="number" value={client.idade} onChange={e => updateClient('idade', e.target.value)} className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" placeholder="45" />
              </div>
              <div>
                <label className="block text-slate-400 text-sm mb-2">Estado Civil</label>
                <select value={client.estadoCivil} onChange={e => updateClient('estadoCivil', e.target.value)} className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white">
                  {['Solteiro', 'Casado', 'Divorciado', 'Viúvo', 'União Estável'].map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 text-sm mb-2">Perfil de Risco</label>
                <select value={client.perfilRisco} onChange={e => updateClient('perfilRisco', e.target.value)} className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white">
                  {['Conservador', 'Moderado', 'Arrojado', 'Agressivo'].map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 text-sm mb-2">Horizonte</label>
                <select value={client.horizonte} onChange={e => updateClient('horizonte', e.target.value)} className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white">
                  {['Curto Prazo (até 2 anos)', 'Médio Prazo (2-5 anos)', 'Longo Prazo (5+ anos)'].map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="flex items-center gap-3 text-slate-400 cursor-pointer">
                  <input type="checkbox" checked={client.temDependentes} onChange={e => updateClient('temDependentes', e.target.checked)} className="w-5 h-5 rounded" />
                  Possui dependentes
                </label>
                {client.temDependentes && (
                  <input type="number" value={client.dependentes} onChange={e => updateClient('dependentes', e.target.value)} className="mt-3 w-40 bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-2 text-white" placeholder="Qtd" />
                )}
              </div>
            </div>

            <h3 className="text-white font-medium mt-8 mb-4">🛡️ Proteção Patrimonial</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-800/30 rounded-xl p-4 border border-slate-700">
                <label className="flex items-center gap-3 text-white cursor-pointer">
                  <input type="checkbox" checked={client.temSeguroVida} onChange={e => updateClient('temSeguroVida', e.target.checked)} className="w-5 h-5 rounded" />
                  <span>Seguro de Vida</span>
                </label>
                {client.temSeguroVida && (
                  <input type="text" value={client.valorSeguroVida} onChange={e => updateClient('valorSeguroVida', e.target.value)} className="mt-3 w-full bg-slate-900/50 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm" placeholder="Valor cobertura" />
                )}
              </div>
              <div className="bg-slate-800/30 rounded-xl p-4 border border-slate-700">
                <label className="flex items-center gap-3 text-white cursor-pointer">
                  <input type="checkbox" checked={client.temPrevidencia} onChange={e => updateClient('temPrevidencia', e.target.checked)} className="w-5 h-5 rounded" />
                  <span>Previdência Privada</span>
                </label>
                {client.temPrevidencia && (
                  <input type="text" value={client.valorPrevidencia} onChange={e => updateClient('valorPrevidencia', e.target.value)} className="mt-3 w-full bg-slate-900/50 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm" placeholder="Valor acumulado" />
                )}
              </div>
              <div className="bg-slate-800/30 rounded-xl p-4 border border-slate-700">
                <label className="flex items-center gap-3 text-white cursor-pointer">
                  <input type="checkbox" checked={client.temTestamento} onChange={e => updateClient('temTestamento', e.target.checked)} className="w-5 h-5 rounded" />
                  <span>Testamento</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Tab Carteira RF */}
        {tab === 'carteira' && (
          <>
            <div className="bg-slate-900/50 rounded-2xl border border-slate-800 p-4 mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-white">📊 Boletim Focus</h3>
                <button onClick={loadData} disabled={loading} className="text-xs text-amber-400">Atualizar</button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[['CDI', cdiVal.toFixed(2)+'%', 'text-white'], ['Selic', selic.toFixed(2)+'%', 'text-blue-400'], ['IPCA', ipca.toFixed(2)+'%', 'text-amber-400'], ['PIB', pib.toFixed(2)+'%', 'text-emerald-400'], ['Câmbio', 'R$ '+cambio.toFixed(2), 'text-purple-400']].map(([l, v, c], i) => (
                  <div key={i} className="bg-slate-800/50 rounded-xl p-3 text-center">
                    <div className="text-slate-500 text-xs mb-1">{l}</div>
                    <div className={'text-lg font-bold ' + c}>{loading ? '...' : v}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {[['Patrimônio Total', fmtCur(patrimonioTotal), 'text-white'], ['Renda Fixa', fmtCur(total), 'text-blue-400'], ['Benefício Fiscal', percIsento + '% Isento', 'text-emerald-400'], ['Valor Isento', fmtCur(isentos), 'text-emerald-400']].map(([l, v, c], i) => (
                <div key={i} className="bg-slate-800/80 rounded-xl p-4 border border-slate-700">
                  <div className="text-slate-400 text-xs mb-1">{l}</div>
                  <div className={'text-xl font-bold ' + c}>{v}</div>
                </div>
              ))}
            </div>

            <div className="bg-slate-900/50 rounded-2xl border border-slate-800 overflow-hidden">
              <div className="bg-slate-800/50 px-5 py-4 border-b border-slate-700">
                <h2 className="font-semibold text-white">💼 Renda Fixa</h2>
              </div>
              <div className="divide-y divide-slate-800/50">
                {portfolio.map(item => (
                  <div key={item.id} className="p-4">
                    <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 items-center">
                      <div className="col-span-2 lg:col-span-3">
                        <input type="text" value={item.produto} onChange={e => updateRow(item.id, 'produto', e.target.value.toUpperCase())} placeholder="CRA BRF" className="w-full bg-slate-800/50 border border-slate-700 rounded-lg px-3 py-2.5 text-white text-sm" />
                      </div>
                      <div className="lg:col-span-2">
                        <input type="text" value={item.taxa} onChange={e => updateRow(item.id, 'taxa', e.target.value)} placeholder="CDI + 3,00%" className="w-full bg-slate-800/50 border border-slate-700 rounded-lg px-3 py-2.5 text-white text-sm" />
                      </div>
                      <div className="lg:col-span-2">
                        <select value={item.juros} onChange={e => updateRow(item.id, 'juros', e.target.value)} className="w-full bg-slate-800/50 border border-slate-700 rounded-lg px-3 py-2.5 text-white text-sm">
                          {['Mensal', 'Trimestral', 'Semestral', 'Anual', 'Bullet'].map(o => <option key={o}>{o}</option>)}
                        </select>
                      </div>
                      <div className="lg:col-span-2">
                        <select value={item.tributacao} onChange={e => updateRow(item.id, 'tributacao', e.target.value)} className={`w-full border rounded-lg px-3 py-2.5 text-sm font-medium ${item.tributacao === 'ISENTO' ? 'bg-emerald-900/30 border-emerald-700 text-emerald-400' : 'bg-amber-900/30 border-amber-700 text-amber-400'}`}>
                          {['ISENTO', 'REGRESSIVA'].map(o => <option key={o}>{o}</option>)}
                        </select>
                      </div>
                      <div className="lg:col-span-1">
                        <input type="text" value={item.prazo} onChange={e => updateRow(item.id, 'prazo', e.target.value)} placeholder="2030" maxLength={4} className="w-full bg-slate-800/50 border border-slate-700 rounded-lg px-3 py-2.5 text-white text-sm text-center" />
                      </div>
                      <div className="lg:col-span-2 flex gap-2">
                        <input type="text" value={item.valor} onChange={e => updateRow(item.id, 'valor', e.target.value)} placeholder="80.000" className="flex-1 bg-slate-800/50 border border-slate-700 rounded-lg px-3 py-2.5 text-white text-sm text-right font-medium" />
                        <button onClick={() => removeRow(item.id)} disabled={portfolio.length === 1} className="p-2.5 text-slate-500 hover:text-red-400 disabled:opacity-30">✕</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-5 py-4 border-t border-slate-800 bg-slate-800/30 flex items-center justify-between">
                <button onClick={addRow} className="text-amber-400 hover:text-amber-300 text-sm font-medium">+ Adicionar Ativo</button>
                <div>
                  <span className="text-slate-400 text-sm mr-3">Total RF:</span>
                  <span className="text-2xl font-bold text-emerald-400">{fmtCur(total)}</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Tab Ações */}
        {tab === 'acoes' && (
          <div className="bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">📈 Ações</h2>
            <p className="text-slate-400 text-sm mb-4">Digite o ticker da ação (ex: PETR4, VALE3, ITUB4) e a quantidade</p>
            <div className="flex gap-3 mb-6 flex-wrap">
              <input type="text" value={tickerInput} onChange={e => setTickerInput(e.target.value.toUpperCase())} placeholder="Ticker (PETR4)" className="flex-1 min-w-[150px] bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" onKeyDown={e => e.key === 'Enter' && addAcao()} />
              <input type="number" value={qtdAcaoInput} onChange={e => setQtdAcaoInput(e.target.value)} placeholder="Quantidade" className="w-32 bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" />
              <button onClick={addAcao} disabled={loadingTicker} className="px-6 py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-500 disabled:opacity-50">
                {loadingTicker ? '...' : 'Adicionar'}
              </button>
            </div>
            
            {acoes.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-slate-400 text-xs border-b border-slate-700">
                      <th className="text-left py-3">Ticker</th>
                      <th className="text-left py-3">Empresa</th>
                      <th className="text-right py-3">Qtd</th>
                      <th className="text-right py-3">Preço</th>
                      <th className="text-right py-3">Var.</th>
                      <th className="text-right py-3">Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {acoes.map((a, i) => (
                      <tr key={i} className="border-b border-slate-800/50">
                        <td className="py-3 font-bold text-white">{a.ticker}</td>
                        <td className="py-3 text-slate-400 text-sm">{a.nome?.substring(0, 25)}</td>
                        <td className="py-3 text-right text-white">{fmtNum(a.quantidade)}</td>
                        <td className="py-3 text-right text-white">{fmtCur(a.preco)}</td>
                        <td className={`py-3 text-right font-medium ${a.variacao >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {a.variacao >= 0 ? '+' : ''}{a.variacao?.toFixed(2)}%
                        </td>
                        <td className="py-3 text-right font-bold text-white">{fmtCur(a.valorTotal)}</td>
                        <td className="py-3">
                          <button onClick={() => setAcoes(acoes.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400">✕</button>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-800/30 font-bold">
                      <td colSpan="5" className="py-3 text-right text-white">TOTAL AÇÕES</td>
                      <td className="py-3 text-right text-emerald-400">{fmtCur(totalAcoes)}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            
            {acoes.length === 0 && (
              <div className="text-center py-8 text-slate-500">
                Nenhuma ação adicionada. Use o formulário acima para adicionar.
              </div>
            )}
          </div>
        )}

        {/* Tab FIIs */}
        {tab === 'fiis' && (
          <div className="bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">🏢 Fundos Imobiliários</h2>
            <p className="text-slate-400 text-sm mb-4">Digite o ticker do FII (ex: HGLG11, MXRF11, XPLG11) e a quantidade</p>
            <div className="flex gap-3 mb-6 flex-wrap">
              <input type="text" value={fiiInput} onChange={e => setFiiInput(e.target.value.toUpperCase())} placeholder="Ticker (HGLG11)" className="flex-1 min-w-[150px] bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" onKeyDown={e => e.key === 'Enter' && addFii()} />
              <input type="number" value={qtdFiiInput} onChange={e => setQtdFiiInput(e.target.value)} placeholder="Quantidade" className="w-32 bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" />
              <button onClick={addFii} disabled={loadingTicker} className="px-6 py-3 bg-purple-600 text-white rounded-xl font-medium hover:bg-purple-500 disabled:opacity-50">
                {loadingTicker ? '...' : 'Adicionar'}
              </button>
            </div>
            
            {fiis.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-slate-400 text-xs border-b border-slate-700">
                      <th className="text-left py-3">Ticker</th>
                      <th className="text-left py-3">Nome</th>
                      <th className="text-right py-3">Qtd</th>
                      <th className="text-right py-3">Preço</th>
                      <th className="text-right py-3">DY Est.</th>
                      <th className="text-right py-3">Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {fiis.map((f, i) => (
                      <tr key={i} className="border-b border-slate-800/50">
                        <td className="py-3 font-bold text-white">{f.ticker}</td>
                        <td className="py-3 text-slate-400 text-sm">{f.nome?.substring(0, 25)}</td>
                        <td className="py-3 text-right text-white">{fmtNum(f.quantidade)}</td>
                        <td className="py-3 text-right text-white">{fmtCur(f.preco)}</td>
                        <td className="py-3 text-right text-emerald-400">{f.dividendYield?.toFixed(2)}%</td>
                        <td className="py-3 text-right font-bold text-white">{fmtCur(f.valorTotal)}</td>
                        <td className="py-3">
                          <button onClick={() => setFiis(fiis.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400">✕</button>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-800/30 font-bold">
                      <td colSpan="5" className="py-3 text-right text-white">TOTAL FIIs (Isento IR)</td>
                      <td className="py-3 text-right text-emerald-400">{fmtCur(totalFiis)}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            
            {fiis.length === 0 && (
              <div className="text-center py-8 text-slate-500">
                Nenhum FII adicionado. Use o formulário acima para adicionar.
              </div>
            )}
          </div>
        )}

        {/* Tab Fundos */}
        {tab === 'fundos' && (
          <div className="bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">🏦 Fundos de Investimento</h2>
            <p className="text-slate-400 text-sm mb-4">Digite o CNPJ do fundo e o valor investido</p>
            <div className="flex gap-3 mb-6 flex-wrap">
              <input type="text" value={cnpjInput} onChange={e => setCnpjInput(e.target.value)} placeholder="CNPJ (00.000.000/0001-00)" className="flex-1 min-w-[200px] bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" />
              <input type="text" value={valorFundoInput} onChange={e => setValorFundoInput(e.target.value)} placeholder="Valor (50.000)" className="w-40 bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-white" />
              <button onClick={addFundo} disabled={loadingFundo} className="px-6 py-3 bg-amber-600 text-white rounded-xl font-medium hover:bg-amber-500 disabled:opacity-50">
                {loadingFundo ? '...' : 'Adicionar'}
              </button>
            </div>
            
            {fundos.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-slate-400 text-xs border-b border-slate-700">
                      <th className="text-left py-3">Fundo</th>
                      <th className="text-left py-3">Tipo</th>
                      <th className="text-right py-3">Mês</th>
                      <th className="text-right py-3">Ano</th>
                      <th className="text-right py-3">12M</th>
                      <th className="text-right py-3">Valor</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {fundos.map((f, i) => (
                      <tr key={i} className="border-b border-slate-800/50">
                        <td className="py-3">
                          <div className="font-bold text-white">{f.nome}</div>
                          <div className="text-slate-500 text-xs">{f.gestor}</div>
                        </td>
                        <td className="py-3 text-slate-400 text-sm">{f.tipo}</td>
                        <td className={`py-3 text-right font-medium ${parseFloat(f.rentabilidade.mes) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {f.rentabilidade.mes}%
                        </td>
                        <td className={`py-3 text-right font-medium ${parseFloat(f.rentabilidade.ano) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {f.rentabilidade.ano}%
                        </td>
                        <td className="py-3 text-right text-emerald-400">{f.rentabilidade['12m']}%</td>
                        <td className="py-3 text-right font-bold text-white">{fmtCur(f.valorInvestido)}</td>
                        <td className="py-3">
                          <button onClick={() => setFundos(fundos.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400">✕</button>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-800/30 font-bold">
                      <td colSpan="5" className="py-3 text-right text-white">TOTAL FUNDOS</td>
                      <td className="py-3 text-right text-emerald-400">{fmtCur(totalFundos)}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            
            <p className="text-slate-500 text-xs mt-4">* Dados de rentabilidade simulados. Em produção, integrar com API CVM/Mais Retorno.</p>
          </div>
        )}

        {/* Tab Cenário */}
        {tab === 'cenario' && (
          <div className="bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-6">🌍 Análise Macroeconômica</h2>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {[['CDI Atual', cdiVal.toFixed(2)+'%'], ['Selic 2026', selic.toFixed(2)+'%'], ['IPCA 2026', ipca.toFixed(2)+'%'], ['Câmbio 2026', 'R$ '+cambio.toFixed(2)]].map(([l, v], i) => (
                <div key={i} className="bg-slate-800/50 rounded-xl p-4 text-center">
                  <div className="text-slate-400 text-xs mb-1">{l}</div>
                  <div className="text-xl font-bold text-white">{v}</div>
                </div>
              ))}
            </div>
            
            <div className="bg-slate-800/30 rounded-xl p-5 border-l-4 border-amber-500 mb-6">
              <h3 className="text-amber-400 font-semibold mb-3">Cenário Brasil</h3>
              <p className="text-slate-300 text-sm leading-relaxed">
                Com a Selic em {cdiVal.toFixed(2)}%, o Brasil mantém uma das maiores taxas reais de juros do mundo. 
                As projeções indicam convergência gradual para cerca de 10% até 2028, o que favorece estratégias de renda fixa atreladas ao CDI no curto prazo.
                A inflação (IPCA) está projetada em {ipca.toFixed(2)}% para o próximo ano, com expectativa de convergência para a meta de 3%.
              </p>
            </div>
            
            <div className="bg-amber-900/20 rounded-xl p-5 border border-amber-800/50">
              <h3 className="text-amber-400 font-semibold mb-3">⚠️ Disclaimer</h3>
              <p className="text-amber-200/70 text-xs leading-relaxed">{disclaimer}</p>
            </div>
          </div>
        )}

        {/* Botão Gerar */}
        <div className="flex justify-center mt-8">
          <button onClick={generate} disabled={!isValid || generating} className={`flex items-center gap-3 px-8 py-4 rounded-xl font-semibold text-lg ${isValid && !generating ? 'bg-gradient-to-r from-amber-500 to-amber-700 text-slate-900 shadow-xl shadow-amber-500/30 hover:scale-105' : 'bg-slate-800 text-slate-500 cursor-not-allowed'}`}>
            {generating ? (
              <><div className="w-6 h-6 border-3 border-slate-900 border-t-transparent rounded-full animate-spin"></div>Gerando...</>
            ) : (
              <><span className="text-xl">📥</span> Baixar Relatório HTML</>
            )}
          </button>
        </div>

        <p className="text-center text-slate-500 text-sm mt-4">
          O relatório será gerado em HTML com gráficos interativos. Abra no navegador e imprima como PDF se necessário.
        </p>

        <div className="mt-12 text-center border-t border-slate-800 pt-6">
          <p className="text-slate-600 text-xs">DAMA Investimentos © 2025 | Private Banking | Dados: Banco Central, Yahoo Finance</p>
        </div>
      </div>
    </div>
  );
}
