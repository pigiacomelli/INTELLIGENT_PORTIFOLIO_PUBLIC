import { useMemo, useRef, useState } from 'react';
import { CATEGORIES, type Portfolio } from '../utils/dashboardUtils';
import { analyzePortfolio, assetKey, exposureRows, money, percent, type AssetMetadata } from '../utils/portfolioAnalysis';
import { simulateContribution } from '../utils/contribution';
import { FgcDistribution } from './FgcDistribution';

type Props = { portfolio: Portfolio; metadata: AssetMetadata; metrics: ReturnType<typeof analyzePortfolio> };
const formatWeight = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const weight = (value: number | null, total: number) => value === null || !total ? null : value * 100 / total;
const showWeight = (n: number | null) => n === null ? '—' : formatWeight.format(n) + '%';

export function ContributionSimulator({ portfolio, metadata, metrics }: Props) {
    const [lines, setLines] = useState([{ id: 0, key: '', amount: '' }]);
    const nextId = useRef(1);
    const result = useMemo(() => simulateContribution(portfolio, metadata, lines), [portfolio, metadata, lines]);
    const options = useMemo(() => [...new Map(metrics.positions.map(asset => [assetKey(asset.category, asset), asset])).values()]
        .sort((a,b) => a.ticker.localeCompare(b.ticker, 'pt-BR')), [metrics]);
    const update = (id: number, patch: { key?: string; amount?: string }) =>
        setLines(current => current.map(line => line.id === id ? { ...line, ...patch } : line));
    const { projected, amount } = result;
    const currentRows = exposureRows(metrics);
    return <div className="analysis-page simulation">
        <div className="analysis-title-row"><div><h2>Simular aporte</h2><p>Distribua dinheiro novo entre seus ativos e compare o resultado com a carteira de hoje.</p></div></div>
        {portfolio.missingQuotes ? <p className="analysis-note">Complete as cotações das posições para simular com o patrimônio integral.</p> : <>
        <section className="glass-card analysis-section"><h3>Distribuição do aporte</h3>
            {lines.map((line, i) => <div className="simulation-line" key={line.id}>
                <label>Ativo da parcela {i + 1}<select value={line.key} onChange={e => update(line.id, { key: e.target.value })}>
                    <option value="">Selecione um ativo</option>
                    {options.map(asset => { const key = assetKey(asset.category, asset);
                        return <option key={key} value={key}>{asset.ticker} · {CATEGORIES.find(c => c.id === asset.category)?.label ?? asset.category}</option>;
                    })}
                </select></label>
                <label>Valor em reais<input inputMode="decimal" placeholder="0,00" value={line.amount} onChange={e => update(line.id, { amount: e.target.value })} /></label>
                {lines.length > 1 && <button className="analysis-button analysis-button--quiet" aria-label={'Remover parcela ' + (i + 1)} onClick={() => setLines(current => current.filter(row => row.id !== line.id))}>Remover</button>}
            </div>)}
            <button className="analysis-button" onClick={() => { const id = nextId.current++; setLines(current => [...current, { id, key: '', amount: '' }]); }}>Adicionar outra parcela</button>
            {result.error && <p role="status" className="analysis-note">{result.error}</p>}
        </section>
        {projected && amount && <>
            <section aria-label="Resumo da simulação" className="simulation-kpis">
                {[['Aporte total', money(amount)], ['Patrimônio após aporte', money(projected.total)], ['Aporte na carteira final', showWeight(weight(amount, projected.total))]].map(([label, value]) =>
                    <div className="glass-card analysis-section" key={label}><small>{label}</small><strong>{value}</strong></div>)}
            </section>
            <section className="glass-card analysis-section"><h3>Impacto nas exposições</h3>
                <div className="simulation-scroll"><table className="holdings-table"><thead><tr>
                    <th>Exposição</th><th>Peso hoje</th><th>Do aporte</th><th>Valor final</th><th>Peso final</th><th>Variação (p.p.)</th>
                </tr></thead><tbody>{exposureRows(projected).map((row, i) => {
                    const prior = currentRows[i].value;
                    const from = weight(prior, metrics.total);
                    const to = weight(row.value, projected.total);
                    const delta = to === null || from === null ? null : Number((to - from).toFixed(2));
                    const unclassifiedUsd = row.id === 'usd' && projected.usdCovered - metrics.usdCovered < amount - 0.005;
                    return <tr key={row.id}><th scope="row">{row.label}</th><td>{showWeight(from)}</td>
                        <td>{row.value === null || unclassifiedUsd ? '—' : money(row.value - (prior ?? 0))}</td>
                        <td>{row.value === null ? '—' : money(row.value)}</td><td>{showWeight(to)}</td>
                        <td>{delta === null ? '—' : (delta > 0 ? '+' : '') + formatWeight.format(delta || 0)}</td></tr>;
                })}</tbody></table></div>
                <p className="analysis-note">Uma posição pode contribuir para várias exposições. Os pesos usam o patrimônio total após cada cenário.</p>
                {projected.usdCovered < projected.total - 0.005 && <p className="analysis-note">Dólar informado para {percent(projected.usdCovered / projected.total * 100)} da carteira simulada. A linha considera a parcela conhecida.</p>}
                {projected.incomeUnknown > 0 && <p className="analysis-note">{money(projected.incomeUnknown)} em fundos ou ETFs sem tipo de renda definido. Classifique-os em Alocação para completar os pesos de renda fixa e variável.</p>}
            </section><div className="simulation-fgc"><FgcDistribution before={metrics} after={projected} /></div>
        </>}
        </>}
    </div>;
}
