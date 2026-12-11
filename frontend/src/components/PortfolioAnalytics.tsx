import { ContributionSimulator } from './ContributionSimulator';
import { useMemo, useState } from 'react';
import type { Asset, Portfolio } from '../utils/dashboardUtils';
import { ExposureSummary, PortfolioAllocationOverview } from './PortfolioAllocationOverview';
import {
    analyzePortfolio, assetKey, categoryExposure, MACRO_CLASSES, money, percent,
    type AllocationTargets, type AnalysisData, type AssetMetadata
} from '../utils/portfolioAnalysis';

type View = 'overview' | 'allocation' | 'risks' | 'simulator';
type Props = {
    view: View;
    portfolio: Portfolio;
    analysis: AnalysisData;
    onSaveSettings: (targets: AllocationTargets | null, assetMetadata: AssetMetadata) => Promise<void>;
};

const categoryName: Record<string, string> = {
    acoes: 'Ações BR', acoes_internacionais: 'Ações internacionais', etfs: 'ETFs BR',
    etfs_internacional: 'ETFs internacionais', bonds: 'Bonds', fiis: 'FIIs',
    fundos: 'Fundos', imoveis: 'Imóveis', renda_fixa: 'Renda fixa', tesouro: 'Tesouro',
    coe: 'COE', cripto: 'Cripto', caixa: 'Caixa'
};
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

export function PortfolioAnalytics({ view, portfolio, analysis, onSaveSettings }: Props) {
    const metrics = useMemo(() => analyzePortfolio(portfolio, analysis.assetMetadata), [portfolio, analysis.assetMetadata]);
    const [editingTargets, setEditingTargets] = useState(false);
    const [targetsDraft, setTargetsDraft] = useState<AllocationTargets>(() => analysis.targets || {
        renda_fixa: 0, acoes_br: 0, exterior: 0, imobiliario: 0, alternativos: 0, cripto: 0, caixa: 0
    });
    const [fgcStatus, setFgcStatus] = useState('');
    const [fgcGroup, setFgcGroup] = useState('');
    const [incomeType, setIncomeType] = useState<AssetMetadata[string]['incomeType']>();
    const [deposit, setDeposit] = useState('');
    const [crypto, setCrypto] = useState('');
    const [usd, setUsd] = useState('');
    const [underlying, setUnderlying] = useState('');
    const [editingAsset, setEditingAsset] = useState('');
    const [assetSearch, setAssetSearch] = useState('');
    const [metadataDraft, setMetadataDraft] = useState<{ foreignPercent: string; currency: string; expenseRatio: string; liquidityDays: string; issuer: string; sector: string }>({
        foreignPercent: '', currency: '', expenseRatio: '', liquidityDays: '', issuer: '', sector: ''
    });
    const [error, setError] = useState('');
    const [savedKey, setSavedKey] = useState('');
    const [saving, setSaving] = useState(false);
    const positions = [...new Map(metrics.positions.map(asset => [assetKey(asset.category, asset), asset])).values()]
        .sort((a, b) => a.ticker.localeCompare(b.ticker));
    const filteredPositions = positions.filter(asset => assetKey(asset.category, asset) === editingAsset || `${asset.ticker} ${categoryName[asset.category] || asset.category}`.toLocaleLowerCase('pt-BR').includes(assetSearch.toLocaleLowerCase('pt-BR')));
    const selectedAsset = positions.find(asset => assetKey(asset.category, asset) === editingAsset);
    const fixed = categoryExposure(selectedAsset?.category);
    const targetSum = Object.values(targetsDraft).reduce((sum, value) => sum + value, 0);
    const intlTotal = metrics.directForeign + metrics.indirectForeign;

    const startTargets = () => {
        setTargetsDraft(analysis.targets || {
            renda_fixa: 0, acoes_br: 0, exterior: 0, imobiliario: 0, alternativos: 0, cripto: 0, caixa: 0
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
        setSavedKey('');
        setEditingAsset(key);
        const saved = analysis.assetMetadata[key] || {};
        setFgcStatus(saved.fgcEligible === undefined ? '' : String(saved.fgcEligible));
        setFgcGroup(saved.fgcGroup || '');
        setIncomeType(saved.incomeType);
        setCrypto(saved.cryptoPercent?.toString() || '');
        setUsd(saved.usdPercent?.toString() || '');
        setUnderlying(saved.underlying || '');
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
        if ([Number(crypto), Number(usd)].some(n => !Number.isFinite(n) || n < 0 || n > 100)) return setError('Informe percentuais entre 0 e 100.');
        if (fgcStatus === 'true' && !fgcGroup.trim()) return setError('Informe o conglomerado do título elegível.');
        const next = { ...analysis.assetMetadata, [editingAsset]: {
            incomeType,
            fgcEligible: fgcStatus === '' ? undefined : fgcStatus === 'true',
            fgcGroup: fgcStatus === 'true' ? fgcGroup.trim() : undefined,
            cryptoPercent: parseOptional(crypto), usdPercent: parseOptional(usd), underlying: underlying.trim(),
            ...(foreignPercent === undefined ? {} : { foreignPercent }),
            ...(metadataDraft.currency ? { currency: metadataDraft.currency as 'BRL' | 'USD' | 'EUR' | 'OUTRA' } : {}),
            ...(expenseRatio === undefined ? {} : { expenseRatio }),
            ...(liquidityDays === undefined ? {} : { liquidityDays }),
            ...(metadataDraft.issuer.trim() ? { issuer: metadataDraft.issuer.trim() } : {}),
            ...(metadataDraft.sector.trim() ? { sector: metadataDraft.sector.trim() } : {})
        } };
        setSaving(true); setError('');
        try { await onSaveSettings(analysis.targets, next); setSavedKey(editingAsset); }
        catch { setError('Não foi possível salvar os detalhes do ativo.'); }
        finally { setSaving(false); }
    };
    if (view === 'simulator') return <ContributionSimulator portfolio={portfolio} metadata={analysis.assetMetadata} metrics={metrics} />;
    if (view === 'overview') return <div className="analysis-page"><PortfolioAllocationOverview metrics={metrics} /><ExposureSummary metrics={metrics} /></div>;

    if (view === 'allocation') return <div className="analysis-page">
        <div className="analysis-title-row"><div><h2>Alocação</h2><p>Compare a distribuição atual com suas metas. Metas não alteram investimentos.</p></div><button className="analysis-button" onClick={startTargets}>Definir metas</button></div>
        <ExposureSummary metrics={metrics} />
        <section onChange={() => setSavedKey('')} className="glass-card analysis-section"><h3>Editar exposição por ativo</h3><p>Informe a parcela do valor do ativo em cada exposição. Um mesmo real pode estar exposto a cripto, ao exterior e ao dólar.</p><div className="analysis-form-grid"><label>Buscar ativo<input type="search" placeholder="Nome ou ticker" value={assetSearch} onChange={event => setAssetSearch(event.target.value)} /></label><label>Ativo<select value={editingAsset} onChange={event => selectAsset(event.target.value)}><option value="">Selecione um ativo</option>{filteredPositions.map(asset => <option key={assetKey(asset.category, asset)} value={assetKey(asset.category, asset)}>{asset.ticker} · {categoryName[asset.category] || asset.category}</option>)}</select></label></div>{selectedAsset && <>
            {fixed.foreignPercent !== undefined && <p className="analysis-note">{selectedAsset.category === 'bonds'
                ? 'Bonds entram integralmente em renda fixa e na carteira internacional. A parcela em dólar é informada por ativo.'
                : 'Nesta carteira, ETFs internacionais entram integralmente nas exposições internacional e ao dólar.'}</p>}
            <div className="analysis-form-grid">
            <label>Cripto (%)<input type="number" min="0" max="100" step="any" placeholder="Não informado" disabled={fixed.cryptoPercent !== undefined} value={fixed.cryptoPercent ?? crypto} onChange={e => setCrypto(e.target.value)} /></label>
            {['etfs', 'etfs_internacional', 'fundos'].includes(selectedAsset.category) && <label>Tipo de renda da parcela fora de cripto
                <select value={incomeType || ''} onChange={e => setIncomeType(e.target.value as typeof incomeType || undefined)}>
                    <option value="">Não informado</option><option value="fixed">Renda fixa</option><option value="variable">Renda variável</option>
                </select></label>}
            {selectedAsset.category === 'renda_fixa' && <><label>Garantia ordinária do FGC
                <select value={fgcStatus} onChange={e => setFgcStatus(e.target.value)}>
                    <option value="">Não informada</option><option value="true">Título elegível</option><option value="false">Sem cobertura</option>
                </select></label>{fgcStatus === 'true' && <label>Instituição ou conglomerado emissor
                    <input list="fgc-groups" maxLength={100} value={fgcGroup} onChange={e => setFgcGroup(e.target.value)} />
                    <datalist id="fgc-groups">{[...metrics.fgcGroups.keys()].map(group => <option key={group} value={group} />)}</datalist>
                </label>}</>}
            <label>Referência econômica<input maxLength={100} placeholder="Ex.: Bitcoin" value={underlying} onChange={e => setUnderlying(e.target.value)} /></label>
            <label>Exposição ao dólar (%)<input type="number" min="0" max="100" step="any" placeholder="Não informada" disabled={fixed.usdPercent !== undefined} value={fixed.usdPercent ?? usd} onChange={e => setUsd(e.target.value)} /></label><label>Parcela internacional (%)<input type="number" min="0" max="100" step="0.1" placeholder="Não informado" disabled={fixed.foreignPercent !== undefined} value={fixed.foreignPercent ?? metadataDraft.foreignPercent} onChange={event => setMetadataDraft(current => ({ ...current, foreignPercent: event.target.value }))} /></label><label>Moeda de cotação<select value={metadataDraft.currency} onChange={event => setMetadataDraft(current => ({ ...current, currency: event.target.value }))}><option value="">Não informada</option><option value="BRL">BRL</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="OUTRA">Outra</option></select></label><label>Taxa anual (%)<input type="number" min="0" max="100" step="0.01" placeholder="Não informada" value={metadataDraft.expenseRatio} onChange={event => setMetadataDraft(current => ({ ...current, expenseRatio: event.target.value }))} /></label><label>Liquidez (dias)<input type="number" min="0" step="1" placeholder="Não informada" value={metadataDraft.liquidityDays} onChange={event => setMetadataDraft(current => ({ ...current, liquidityDays: event.target.value }))} /></label><label>Emissor<input type="text" maxLength={100} placeholder="Não informado" value={metadataDraft.issuer} onChange={event => setMetadataDraft(current => ({ ...current, issuer: event.target.value }))} /></label><label>Setor<input type="text" maxLength={100} placeholder="Não informado" value={metadataDraft.sector} onChange={event => setMetadataDraft(current => ({ ...current, sector: event.target.value }))} /></label></div><div className="analysis-actions"><button className="analysis-button" disabled={saving} onClick={saveMetadata}>Salvar exposição</button>{savedKey === editingAsset && <span role="status">Exposição salva. Totais atualizados.</span>}</div></>}{error && <p className="analysis-error" role="alert">{error}</p>}</section>
        <section className="glass-card analysis-section">
            <h3>Alocação econômica</h3>
            <div className="analysis-macro-list">{MACRO_CLASSES.map(item => {
                const actual = metrics.total ? metrics.macroValues[item.id] / metrics.total * 100 : 0;
                const target = analysis.targets?.[item.id];
                return <div className="analysis-macro-row" key={item.id}>
                    <div><strong>{item.label}</strong><span>{money(metrics.macroValues[item.id])}</span></div>
                    <div className="analysis-macro-row__numbers"><b>{percent(actual)}</b><span>{target === undefined ? 'Sem meta' : `Meta ${percent(target)} · ${percent(actual - target)} de diferença`}</span></div>
                    <div className="analysis-target-track"><div style={{ width: `${actual}%` }} />{target !== undefined && <i style={{ left: `${target}%` }} />}</div>
                </div>;
            })}</div>
            <p className="analysis-note">Cada real aparece em uma única classe. A parcela cripto entra primeiro, seguida da parcela internacional até o limite do saldo. O restante fica na classe de origem ou em Outros investimentos para posições originalmente internacionais ou cripto.</p>
        </section>

        <section className="glass-card analysis-section"><h3>Distribuir aporte por metas</h3>
            {Boolean(portfolio.missingQuotes) && <p>Complete as cotações para simular com o patrimônio integral.</p>}
            <label>Valor do aporte (R$) <input disabled={Boolean(portfolio.missingQuotes)} type="number" min="0.01" step="0.01" value={deposit} onChange={e => setDeposit(e.target.value)} /></label>
            {!portfolio.missingQuotes && Number(deposit) > 0 && Number.isSafeInteger(Math.round(Number(deposit)*100)) && (() => {
                const amount = Math.round(Number(deposit)*100)/100;
                if (!amount) return null;
                const after = metrics.total + amount;
                const targets = analysis.targets;
                const gaps = MACRO_CLASSES.map(c => Math.max(0, after * (targets?.[c.id] || 0)/100 - metrics.macroValues[c.id]));
                const totalGap = gaps.reduce((a,b) => a+b, 0);
                let cumulative = 0;
                let distributed = 0;
                return <><p>Após o aporte: {money(after)}. {metrics.total > 0 && <>O aporte equivale a {percent(amount / metrics.total * 100)} do patrimônio atual e </>}{percent(amount / after * 100)} do patrimônio final.</p>
                {targets && totalGap > 0 ? <table><thead><tr><th>Classe</th><th>Hoje</th><th>Aplicar</th><th>% do aporte</th><th>Após aporte</th></tr></thead><tbody>
                {MACRO_CLASSES.map((c,i) => {
                    cumulative += gaps[i];
                    const cents = Math.round(amount * 100 * cumulative / totalGap);
                    const share = (cents - distributed)/100;
                    distributed = cents;
                    return <tr key={c.id}><td>{c.label}</td><td>{percent(metrics.macroValues[c.id]/(metrics.total || 1)*100)}</td><td>{money(share)}</td><td>{percent(share/amount*100)}</td><td>{percent((metrics.macroValues[c.id]+share)/after*100)}</td></tr>;
                })}</tbody></table> : <p>Defina as metas para distribuir o aporte por classe.</p>}</>;
            })()}</section>
        {editingTargets && <section className="glass-card analysis-section"><h3>Suas metas</h3><div className="analysis-form-grid">{MACRO_CLASSES.map(item => <label key={item.id}>{item.label}<input type="number" min="0" max="100" step="0.1" value={targetsDraft[item.id]} onChange={event => setTargetsDraft(current => ({ ...current, [item.id]: Number(event.target.value) }))} /></label>)}</div><div className="analysis-actions"><span>Soma: {percent(targetSum)}</span><button className="analysis-button" disabled={saving} onClick={saveTargets}>Salvar metas</button><button className="analysis-button analysis-button--quiet" onClick={() => setEditingTargets(false)}>Cancelar</button></div>{error && <p className="analysis-error" role="alert">{error}</p>}</section>}
        <div className="analysis-two-columns">
            <section className="glass-card analysis-section"><h3>Exposição internacional</h3><div className="analysis-big-number">{percent(intlTotal / (metrics.total || 1) * 100)}</div><p>{money(metrics.directForeign)} em classes internacionais · {money(metrics.indirectForeign)} de exposição indireta informada.</p><p className="analysis-note">{money(metrics.unknownLookthrough)} em fundos/ETFs BR ainda sem classificação. A exposição real pode ser maior.</p></section>
            <section className="glass-card analysis-section"><h3>Moeda de cotação informada</h3><ValueRows rows={metrics.currencies} total={metrics.total} empty="Informe a moeda dos ativos para ver a distribuição." /><p className="analysis-note">Cobertura: {percent(metrics.classifiedCurrencyValue / (metrics.total || 1) * 100)} do patrimônio. Moeda de cotação não equivale à exposição cambial dos ativos subjacentes.</p></section>
        </div>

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

    return null;
}
