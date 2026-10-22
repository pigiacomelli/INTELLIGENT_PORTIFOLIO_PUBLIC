import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Asset, Portfolio } from '../utils/dashboardUtils';
import { PortfolioAllocationOverview } from './PortfolioAllocationOverview';
import {
    analyzePortfolio, assetKey, estimatedReturn, MACRO_CLASSES, money, percent,
    type AllocationTargets, type AnalysisData, type AssetMetadata, type CashFlow
} from '../utils/portfolioAnalysis';

type View = 'overview' | 'allocation' | 'risks' | 'performance';
type Props = {
    view: View;
    portfolio: Portfolio;
    analysis: AnalysisData;
    portfolioId: number | null;
    onSaveSettings: (targets: AllocationTargets | null, assetMetadata: AssetMetadata) => Promise<void>;
    onAddFlow: (flow: Omit<CashFlow, 'id'>) => Promise<void>;
    onDeleteFlow: (id: number) => Promise<void>;
    onConfirmFlowHistory: (confirmed: boolean) => Promise<void>;
};

const categoryName: Record<string, string> = {
    acoes: 'Ações BR', acoes_internacionais: 'Ações internacionais', etfs: 'ETFs BR',
    etfs_internacional: 'ETFs internacionais', bonds: 'Bonds', fiis: 'FIIs',
    fundos: 'Fundos', imoveis: 'Imóveis', renda_fixa: 'Renda fixa', tesouro: 'Tesouro',
    coe: 'COE', cripto: 'Cripto', caixa: 'Caixa'
};
const formatDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR');

function ValueRows({ rows, total, limit = 5, empty = 'Nenhum dado informado.' }: {
    rows: { name: string; value: number }[]; total: number; limit?: number; empty?: string;
}) {
    if (!rows.length) return <p className="analysis-empty">{empty}</p>;
    return <div className="analysis-value-list">{rows.slice(0, limit).map(row => (
        <div className="analysis-value-row" key={row.name}>
            <span title={row.name}>{row.name}</span>
            <strong>{percent(total ? row.value / total * 100 : 0)}</strong>
            <small>{money(row.value)}</small>
        </div>
    ))}</div>;
}

export function PortfolioAnalytics({ view, portfolio, analysis, portfolioId, onSaveSettings, onAddFlow, onDeleteFlow, onConfirmFlowHistory }: Props) {
    const metrics = useMemo(() => analyzePortfolio(portfolio, analysis.assetMetadata), [portfolio, analysis.assetMetadata]);
    const [editingTargets, setEditingTargets] = useState(false);
    const [targetsDraft, setTargetsDraft] = useState<AllocationTargets>(() => analysis.targets || {
        renda_fixa: 0, acoes_br: 0, exterior: 0, imobiliario: 0, alternativos: 0, caixa: 0
    });
    const [editingAsset, setEditingAsset] = useState('');
    const [assetSearch, setAssetSearch] = useState('');
    const [metadataDraft, setMetadataDraft] = useState<{ foreignPercent: string; currency: string; expenseRatio: string; liquidityDays: string; issuer: string; sector: string }>({
        foreignPercent: '', currency: '', expenseRatio: '', liquidityDays: '', issuer: '', sector: ''
    });
    const [flowType, setFlowType] = useState<'aporte' | 'retirada'>('aporte');
    const [flowDate, setFlowDate] = useState(new Date().toISOString().slice(0, 10));
    const [flowAmount, setFlowAmount] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [cdi, setCdi] = useState<{ returnPercent: number; throughDate: string } | null>(null);
    const allocations = Object.entries(portfolio.totais).filter(([, value]) => value > 0)
        .map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    const positions = [...new Map(metrics.positions.map(asset => [assetKey(asset.category, asset), asset])).values()]
        .sort((a, b) => a.ticker.localeCompare(b.ticker));
    const filteredPositions = positions.filter(asset => assetKey(asset.category, asset) === editingAsset || `${asset.ticker} ${categoryName[asset.category] || asset.category}`.toLocaleLowerCase('pt-BR').includes(assetSearch.toLocaleLowerCase('pt-BR')));
    const selectedAsset = positions.find(asset => assetKey(asset.category, asset) === editingAsset);
    const targetSum = Object.values(targetsDraft).reduce((sum, value) => sum + value, 0);
    const intlTotal = metrics.directForeign + metrics.indirectForeign;
    const cash = metrics.macroValues.caixa;
    const topAsset = metrics.topAssets[0];
    const returnEstimate = estimatedReturn(analysis);
    const firstSnapshot = analysis.snapshots[0]?.date;
    const lastSnapshot = analysis.snapshots.at(-1)?.date;

    useEffect(() => {
        if (view !== 'performance' || !portfolioId || !firstSnapshot || !lastSnapshot || firstSnapshot === lastSnapshot) return;
        let active = true;
        axios.get('/api/portfolio/analysis/benchmark', { params: { portfolioId, from: firstSnapshot, to: lastSnapshot } })
            .then(response => { if (active) setCdi(response.data.returnPercent === undefined ? null : response.data); })
            .catch(() => { if (active) setCdi(null); });
        return () => { active = false; };
    }, [view, portfolioId, firstSnapshot, lastSnapshot]);

    const startTargets = () => {
        setTargetsDraft(analysis.targets || {
            renda_fixa: 0, acoes_br: 0, exterior: 0, imobiliario: 0, alternativos: 0, caixa: 0
        });
        setEditingTargets(true);
        setError('');
    };
    const saveTargets = async () => {
        if (Math.abs(targetSum - 100) > 0.01) return setError('As metas devem somar 100%.');
        setSaving(true); setError('');
        try { await onSaveSettings(targetsDraft, analysis.assetMetadata); setEditingTargets(false); }
        catch { setError('Não foi possível salvar as metas.'); }
        finally { setSaving(false); }
    };
    const selectAsset = (key: string) => {
        setEditingAsset(key);
        const saved = analysis.assetMetadata[key] || {};
        setMetadataDraft({
            foreignPercent: saved.foreignPercent?.toString() || '', currency: saved.currency || '',
            expenseRatio: saved.expenseRatio?.toString() || '', liquidityDays: saved.liquidityDays?.toString() || '',
            issuer: saved.issuer || '', sector: saved.sector || ''
        });
        setError('');
    };
    const saveMetadata = async () => {
        if (!selectedAsset) return;
        const parseOptional = (value: string) => value.trim() === '' ? undefined : Number(value);
        const foreignPercent = parseOptional(metadataDraft.foreignPercent);
        const expenseRatio = parseOptional(metadataDraft.expenseRatio);
        const liquidityDays = parseOptional(metadataDraft.liquidityDays);
        if ([foreignPercent, expenseRatio].some(value => value !== undefined && (!Number.isFinite(value) || value < 0 || value > 100)) ||
            (liquidityDays !== undefined && (!Number.isInteger(liquidityDays) || liquidityDays < 0))) {
            return setError('Revise os percentuais e o prazo de liquidez.');
        }
        const next = { ...analysis.assetMetadata, [editingAsset]: {
            ...(foreignPercent === undefined ? {} : { foreignPercent }),
            ...(metadataDraft.currency ? { currency: metadataDraft.currency as 'BRL' | 'USD' | 'EUR' | 'OUTRA' } : {}),
            ...(expenseRatio === undefined ? {} : { expenseRatio }),
            ...(liquidityDays === undefined ? {} : { liquidityDays }),
            ...(metadataDraft.issuer.trim() ? { issuer: metadataDraft.issuer.trim() } : {}),
            ...(metadataDraft.sector.trim() ? { sector: metadataDraft.sector.trim() } : {})
        } };
        setSaving(true); setError('');
        try { await onSaveSettings(analysis.targets, next); }
        catch { setError('Não foi possível salvar os detalhes do ativo.'); }
        finally { setSaving(false); }
    };
    const saveFlow = async (event: React.FormEvent) => {
        event.preventDefault();
        const amount = Number(flowAmount);
        if (!Number.isFinite(amount) || amount <= 0) return setError('Informe um valor maior que zero.');
        setSaving(true); setError('');
        try { await onAddFlow({ date: flowDate, type: flowType, amount }); setFlowAmount(''); }
        catch { setError('Não foi possível registrar a movimentação.'); }
        finally { setSaving(false); }
    };
    const confirmFlowHistory = async () => {
        setSaving(true); setError('');
        try { await onConfirmFlowHistory(!analysis.flowsCompleteFrom); }
        catch { setError('Não foi possível atualizar a confirmação dos fluxos.'); }
        finally { setSaving(false); }
    };

    if (view === 'overview') return <div className="analysis-page">
        <div className="analysis-kpis">
            <div><span>Patrimônio total</span><strong>{money(metrics.total)}</strong></div>
            <div><span>Caixa disponível</span><strong>{money(cash)}</strong><small>{percent(metrics.total ? cash / metrics.total * 100 : 0)} da carteira</small></div>
            <div><span>Rentabilidade estimada</span><strong>{returnEstimate === null ? '—' : percent(returnEstimate)}</strong><small>{returnEstimate === null ? 'Aguardando histórico completo' : `Desde ${new Date(`${analysis.snapshots[0].date}T12:00:00Z`).toLocaleDateString('pt-BR')}`}</small></div>
        </div>
        <PortfolioAllocationOverview allocations={allocations} total={metrics.total} indirectForeign={metrics.indirectForeign} unknownLookthrough={metrics.unknownLookthrough} />
        <section className="glass-card analysis-section">
            <div className="analysis-section__heading"><h3>O que merece atenção</h3><span>{metrics.positions.length} posições cadastradas</span></div>
            <div className="analysis-attention-grid">
                <div><span>Maior ativo</span><strong>{topAsset?.name || '—'}</strong><small>{topAsset ? `${percent(topAsset.value / (metrics.total || 1) * 100)} · ${money(topAsset.value)}` : 'Sem posições'}</small></div>
                <div><span>Exterior identificado</span><strong>{percent(intlTotal / (metrics.total || 1) * 100)}</strong><small>{metrics.unknownLookthrough > 0 ? `${money(metrics.unknownLookthrough)} em fundos/ETFs BR sem classificação` : 'Classificação informada'}</small></div>
                <div><span>Cotações a revisar</span><strong>{money(metrics.unquotedMarketValue + metrics.staleMarketValue)}</strong><small>Sem cotação automática ou atualizada há mais de 48 h</small></div>
            </div>
        </section>
    </div>;

    if (view === 'allocation') return <div className="analysis-page">
        <div className="analysis-title-row"><div><h2>Alocação</h2><p>Compare a distribuição atual com suas metas. Metas não alteram investimentos.</p></div><button className="analysis-button" onClick={startTargets}>Definir metas</button></div>
        <section className="glass-card analysis-section">
            <h3>Classes principais</h3>
            <div className="analysis-macro-list">{MACRO_CLASSES.map(item => {
                const actual = metrics.total ? metrics.macroValues[item.id] / metrics.total * 100 : 0;
                const target = analysis.targets?.[item.id];
                return <div className="analysis-macro-row" key={item.id}>
                    <div><strong>{item.label}</strong><span>{money(metrics.macroValues[item.id])}</span></div>
                    <div className="analysis-macro-row__numbers"><b>{percent(actual)}</b><span>{target === undefined ? 'Sem meta' : `Meta ${percent(target)} · ${percent(actual - target)} de diferença`}</span></div>
                    <div className="analysis-target-track"><div style={{ width: `${actual}%` }} />{target !== undefined && <i style={{ left: `${target}%` }} />}</div>
                </div>;
            })}</div>
            <p className="analysis-note">ETFs BR são agrupados pela classe de cadastro. A exposição ao exterior dentro deles aparece abaixo quando informada.</p>
        </section>
        {editingTargets && <section className="glass-card analysis-section"><h3>Suas metas</h3><div className="analysis-form-grid">{MACRO_CLASSES.map(item => <label key={item.id}>{item.label}<input type="number" min="0" max="100" step="0.1" value={targetsDraft[item.id]} onChange={event => setTargetsDraft(current => ({ ...current, [item.id]: Number(event.target.value) }))} /></label>)}</div><div className="analysis-actions"><span>Soma: {percent(targetSum)}</span><button className="analysis-button" disabled={saving} onClick={saveTargets}>Salvar metas</button><button className="analysis-button analysis-button--quiet" onClick={() => setEditingTargets(false)}>Cancelar</button></div>{error && <p className="analysis-error" role="alert">{error}</p>}</section>}
        <div className="analysis-two-columns">
            <section className="glass-card analysis-section"><h3>Exposição internacional</h3><div className="analysis-big-number">{percent(intlTotal / (metrics.total || 1) * 100)}</div><p>{money(metrics.directForeign)} em classes internacionais · {money(metrics.indirectForeign)} de exposição indireta informada.</p><p className="analysis-note">{money(metrics.unknownLookthrough)} em fundos/ETFs BR ainda sem classificação. A exposição real pode ser maior.</p></section>
            <section className="glass-card analysis-section"><h3>Moeda de cotação informada</h3><ValueRows rows={metrics.currencies} total={metrics.total} empty="Informe a moeda dos ativos para ver a distribuição." /><p className="analysis-note">Cobertura: {percent(metrics.classifiedCurrencyValue / (metrics.total || 1) * 100)} do patrimônio. Moeda de cotação não equivale à exposição cambial dos ativos subjacentes.</p></section>
        </div>
        <section className="glass-card analysis-section"><h3>Detalhes para a análise</h3><p>Informe exposição internacional, moeda, taxa, liquidez, emissor e setor quando souber esses dados.</p><div className="analysis-form-grid"><label>Buscar ativo<input type="search" placeholder="Nome ou ticker" value={assetSearch} onChange={event => setAssetSearch(event.target.value)} /></label><label>Ativo<select value={editingAsset} onChange={event => selectAsset(event.target.value)}><option value="">Selecione um ativo</option>{filteredPositions.map(asset => <option key={assetKey(asset.category, asset)} value={assetKey(asset.category, asset)}>{asset.ticker} · {categoryName[asset.category] || asset.category}</option>)}</select></label></div>{selectedAsset && <><div className="analysis-form-grid"><label>Exterior indireto (%)<input type="number" min="0" max="100" step="0.1" placeholder="Não informado" value={metadataDraft.foreignPercent} onChange={event => setMetadataDraft(current => ({ ...current, foreignPercent: event.target.value }))} /></label><label>Moeda de cotação<select value={metadataDraft.currency} onChange={event => setMetadataDraft(current => ({ ...current, currency: event.target.value }))}><option value="">Não informada</option><option value="BRL">BRL</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="OUTRA">Outra</option></select></label><label>Taxa anual (%)<input type="number" min="0" max="100" step="0.01" placeholder="Não informada" value={metadataDraft.expenseRatio} onChange={event => setMetadataDraft(current => ({ ...current, expenseRatio: event.target.value }))} /></label><label>Liquidez (dias)<input type="number" min="0" step="1" placeholder="Não informada" value={metadataDraft.liquidityDays} onChange={event => setMetadataDraft(current => ({ ...current, liquidityDays: event.target.value }))} /></label><label>Emissor<input type="text" maxLength={100} placeholder="Não informado" value={metadataDraft.issuer} onChange={event => setMetadataDraft(current => ({ ...current, issuer: event.target.value }))} /></label><label>Setor<input type="text" maxLength={100} placeholder="Não informado" value={metadataDraft.sector} onChange={event => setMetadataDraft(current => ({ ...current, sector: event.target.value }))} /></label></div><div className="analysis-actions"><button className="analysis-button" disabled={saving} onClick={saveMetadata}>Salvar detalhes</button></div></>}{error && <p className="analysis-error" role="alert">{error}</p>}</section>
    </div>;

    if (view === 'risks') {
        const nextYear = new Date(); nextYear.setFullYear(nextYear.getFullYear() + 1);
        const today = new Date().toISOString().slice(0, 10);
        const soon = metrics.maturities.filter(item => item.date >= today && item.date <= nextYear.toISOString().slice(0, 10));
        const slowLiquidity = metrics.positions.filter(asset => (analysis.assetMetadata[assetKey(asset.category, asset)]?.liquidityDays || 0) > 30).reduce((sum, asset) => sum + asset.value, 0);
        const liquidityCovered = metrics.positions.filter(asset => analysis.assetMetadata[assetKey(asset.category, asset)]?.liquidityDays !== undefined).reduce((sum, asset) => sum + asset.value, 0);
        return <div className="analysis-page"><div className="analysis-title-row"><div><h2>Riscos e prazos</h2><p>Concentração por ativo, emissor e setor; instituição aparece separadamente.</p></div></div>
            <div className="analysis-two-columns"><section className="glass-card analysis-section"><h3>Maiores ativos</h3><ValueRows rows={metrics.topAssets} total={metrics.total} /></section><section className="glass-card analysis-section"><h3>Emissores informados</h3><ValueRows rows={metrics.issuers} total={metrics.total} /><p className="analysis-note">{money(metrics.issuerUnknownValue)} em títulos sem emissor identificado. A corretora custodiante não substitui essa informação.</p></section></div>
            <div className="analysis-two-columns"><section className="glass-card analysis-section"><h3>Setores informados</h3><ValueRows rows={metrics.sectors} total={metrics.total} /><p className="analysis-note">{money(metrics.sectorUnknownValue)} em ativos sem setor identificado.</p></section><section className="glass-card analysis-section"><h3>Instituições custodiantes</h3><ValueRows rows={metrics.institutions} total={metrics.total} /></section></div>
            <div className="analysis-two-columns"><section className="glass-card analysis-section"><h3>Vencimentos nos próximos 12 meses</h3><ValueRows rows={soon.map(item => ({ name: `${item.ticker} · ${new Date(`${item.date}T12:00:00Z`).toLocaleDateString('pt-BR')}`, value: item.value }))} total={metrics.total} empty="Nenhum vencimento cadastrado para os próximos 12 meses." /><p className="analysis-note">A lista usa apenas datas de vencimento cadastradas.</p></section><section className="glass-card analysis-section"><h3>Liquidez e qualidade dos dados</h3><div className="analysis-value-list"><div className="analysis-value-row"><span>Liquidez acima de 30 dias</span><strong>{money(slowLiquidity)}</strong></div><div className="analysis-value-row"><span>Liquidez informada</span><strong>{percent(liquidityCovered / (metrics.total || 1) * 100)}</strong></div><div className="analysis-value-row"><span>Sem cotação automática</span><strong>{money(metrics.unquotedMarketValue)}</strong></div><div className="analysis-value-row"><span>Cotação acima de 48 h</span><strong>{money(metrics.staleMarketValue)}</strong></div></div></section></div>
        </div>;
    }

    const netFlows = analysis.cashFlows.reduce((sum, flow) => sum + (flow.type === 'aporte' ? flow.amount : -flow.amount), 0);
    return <div className="analysis-page"><div className="analysis-title-row"><div><h2>Desempenho e custos</h2><p>Evolução do patrimônio e dados necessários para calcular o retorno.</p></div></div>
        <div className="analysis-two-columns"><section className="glass-card analysis-section"><h3>Evolução do patrimônio</h3>{analysis.snapshots.length > 1 ? <div className="analysis-history-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={analysis.snapshots}><XAxis dataKey="date" tickFormatter={date => new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} /><YAxis tickFormatter={value => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(value)} width={65} /><Tooltip formatter={value => money(Number(value))} labelFormatter={label => new Date(`${label}T12:00:00Z`).toLocaleDateString('pt-BR')} /><Line type="monotone" dataKey="totalValue" stroke="var(--accent-blue)" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div> : <p className="analysis-empty">O histórico começa agora. O gráfico aparece após dois dias com registros.</p>}<p className="analysis-note">A evolução inclui aportes e retiradas; não é uma medida de rentabilidade.</p></section><section className="glass-card analysis-section"><h3>Rentabilidade e índices</h3><div className="analysis-big-number">{returnEstimate === null ? 'Ainda indisponível' : percent(returnEstimate)}</div><p>{returnEstimate === null ? 'O retorno depende de pelo menos dois dias de valores registrados e de um histórico completo de aportes e retiradas desde o primeiro valor.' : 'Retorno estimado pelo método Modified Dietz, ajustado pelos aportes e retiradas registrados. Valores diários não dão precisão intradiária.'}</p>{analysis.snapshots.length > 0 && <div className="analysis-actions"><button type="button" className="analysis-button analysis-button--quiet" disabled={saving} onClick={() => void confirmFlowHistory()}>{analysis.flowsCompleteFrom ? 'Desfazer confirmação dos fluxos' : `Confirmo todos os fluxos desde ${new Date(`${analysis.snapshots[0].date}T12:00:00Z`).toLocaleDateString('pt-BR')}`}</button></div>}<div className="analysis-value-list"><div className="analysis-value-row"><span>CDI no período</span><strong>{cdi ? percent(cdi.returnPercent) : "—"}</strong></div></div><p className="analysis-note">
                {cdi ? `CDI acumulado de ${formatDate(firstSnapshot!)} a ${formatDate(cdi.throughDate)}, conforme série diária do Banco Central.` : 'O CDI aparece quando houver pelo menos dois dias registrados e a série oficial estiver disponível.'}
                {' '}IPCA e Ibovespa dependem de séries compatíveis com o período da carteira.
            </p>{error && <p className="analysis-error" role="alert">{error}</p>}</section></div>
        <div className="analysis-two-columns"><section className="glass-card analysis-section"><h3>Aportes e retiradas</h3><p>Registre as movimentações externas para construir um histórico daqui em diante. Compras e vendas dentro da carteira não são aportes.</p><form className="analysis-flow-form" onSubmit={saveFlow}><label>Tipo<select value={flowType} onChange={event => setFlowType(event.target.value as 'aporte' | 'retirada')}><option value="aporte">Aporte</option><option value="retirada">Retirada</option></select></label><label>Data<input type="date" required value={flowDate} onChange={event => setFlowDate(event.target.value)} /></label><label>Valor (R$)<input type="number" min="0.01" step="0.01" required value={flowAmount} onChange={event => setFlowAmount(event.target.value)} /></label><button className="analysis-button" disabled={saving} type="submit">Registrar</button></form><p className="analysis-note">Saldo líquido registrado: {money(netFlows)}. Os registros não modificam suas posições.</p>{analysis.cashFlows.slice(0, 5).map(flow => <div className="analysis-flow-row" key={flow.id}><span>{new Date(`${flow.date}T12:00:00Z`).toLocaleDateString('pt-BR')} · {flow.type}</span><strong>{money(flow.amount)}</strong><button type="button" onClick={() => void onDeleteFlow(flow.id)} aria-label={`Excluir ${flow.type} de ${money(flow.amount)}`}>Excluir</button></div>)}{error && <p className="analysis-error" role="alert">{error}</p>}</section><section className="glass-card analysis-section"><h3>Custos anuais informados</h3><div className="analysis-big-number">{metrics.knownFeeValue ? money(metrics.estimatedAnnualFee) : '—'}</div><p>Estimativa anual das taxas cadastradas, calculada sobre os valores atuais das posições cobertas.</p><p className="analysis-note">Cobertura: {percent(metrics.knownFeeValue / (metrics.total || 1) * 100)} do patrimônio. Não inclui impostos, corretagem nem custos não informados. Cadastre as taxas em Alocação.</p></section></div>
    </div>;
}
