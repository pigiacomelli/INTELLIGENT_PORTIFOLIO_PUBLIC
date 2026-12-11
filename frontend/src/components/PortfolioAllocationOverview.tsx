import { MarketOverview } from './MarketOverview';
import { FgcDistribution } from './FgcDistribution';
import { useState } from 'react';
import { ArrowDownRight, ChevronDown } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { exposureRows, MACRO_CLASSES, money, percent, type analyzePortfolio } from '../utils/portfolioAnalysis';

type Metrics = ReturnType<typeof analyzePortfolio>;

export function ExposureSummary({ metrics }: { metrics: Metrics }) {
    const { total, usdCovered } = metrics;
    const [opened, setOpened] = useState<keyof Metrics['exposureHoldings'] | null>(null);
    const rows = exposureRows(metrics);
    const selected = rows.find(row => row.id === opened);
    return <section aria-label="Exposições da carteira">
        <div className="exposure-cards">{rows.map(row =>
            <button type="button" className={'exposure-card exposure-' + row.id} key={row.id}
                aria-expanded={opened === row.id} aria-controls="exposure-detail"
                onClick={() => setOpened(opened === row.id ? null : row.id)}>
                <span>{row.label}<ChevronDown size={16} aria-hidden="true" /></span>
                <strong>{row.value === null ? 'Não informada' : percent(total ? row.value / total * 100 : 0)}</strong>
                <small>{row.value !== null && money(row.value)}</small>
                <span className="exposure-link">{opened === row.id ? 'Fechar carteira' : 'Ver carteira'} <ArrowDownRight size={14} /></span>
            </button>
        )}</div>
        <div id="exposure-detail" hidden={!selected}>
        {selected && <section className={'glass-card analysis-section exposure-detail exposure-' + selected.id}>
            <h3>{selected.title}</h3>
            {selected.id === 'fixed' && <FgcDistribution before={metrics} after={metrics} />}
            {['variable', 'fixed'].includes(selected.id) && metrics.incomeUnknown > 0 && <p>{money(metrics.incomeUnknown)} em fundos ou ETFs com tipo de renda pendente em Alocação.</p>}
            {selected.id === 'international' && metrics.internationalFixedIncome > 0 && <p>Renda fixa internacional (Bonds): {money(metrics.internationalFixedIncome)}</p>}
            {selected.id === 'usd' && <p>Cobertura informada para {percent(total ? usdCovered / total * 100 : 0)} do patrimônio.</p>}
            {selected.value ? <>
                <p>{money(selected.value)} expostos · {percent(selected.value / total * 100)} da carteira total</p>
                <table className="holdings-table" aria-label={selected.title}><thead><tr>
                    <th>Ativo</th><th>Valor exposto</th><th>Peso no grupo</th><th>Peso no total</th>
                </tr></thead><tbody>{metrics.exposureHoldings[selected.id].map(asset => {
                    const share = asset.value / selected.value! * 100;
                    return <tr key={asset.name}><th scope="row">{asset.name}
                        <span className="exposure-bar" aria-hidden="true"><i style={{ width: share + '%' }} /></span>
                    </th><td>{money(asset.value)}</td><td>{percent(share)}</td><td>{percent(asset.value / total * 100)}</td></tr>;
                })}</tbody></table>
            </> : <p>{selected.value === null ? 'Informe a exposição ao dólar de um ativo para ver sua participação aqui.' : 'Nenhuma posição com valor exposto neste grupo.'}</p>}
        </section>}</div>
    </section>;
}

const classColors = {
    renda_fixa: '#38bdf8', acoes_br: '#34d399', exterior: '#a78bfa',
    imobiliario: '#f472b6', alternativos: '#94a3b8', cripto: '#fbbf24', caixa: '#5eead4'
};

type HoldingRow = { name: string; value: number; color?: string };

function HoldingsTable({ rows, total, label }: { rows: HoldingRow[]; total: number; label: string }) {
    return <table className="holdings-table" aria-label={label}>
        <thead><tr><th scope="col">{label}</th><th scope="col">Valor</th><th scope="col">Peso</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.name}>
            <th scope="row">{row.color && <i aria-hidden="true" style={{ background: row.color }} />}{row.name}</th>
            <td>{money(row.value)}</td><td>{percent(total ? row.value / total * 100 : 0)}</td>
        </tr>)}</tbody>
    </table>;
}

export function PortfolioAllocationOverview({ metrics }: { metrics: Metrics }) {
    const classes = MACRO_CLASSES.map(c => ({ name: c.label, color: classColors[c.id], value: metrics.macroValues[c.id] }))
        .filter(c => c.value > 0).sort((a,b) => b.value - a.value);
    return <div className="holdings-overview">
        <section className="glass-card analysis-section">
            <h2>Composição da carteira</h2>
            {classes.length ? <>
                <div className="overview-donut" role="img" aria-label="Gráfico de composição por classe. Valores na tabela abaixo.">
                    <ResponsiveContainer width="100%" height="100%"><PieChart>
                        <Pie data={classes} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" stroke="var(--bg-dark)" isAnimationActive={false}>
                            {classes.map(c => <Cell key={c.name} fill={c.color} />)}
                        </Pie>
                        <Tooltip formatter={v => money(Number(v))} contentStyle={{background: 'var(--bg-card, #182332)', borderRadius: 10}} itemStyle={{color:'var(--text-main)'}} />
                    </PieChart></ResponsiveContainer>
                    <div className="donut-caption"><strong>{classes.length}</strong><span>{classes.length === 1 ? 'classe' : 'classes'}</span></div>
                </div>
                <HoldingsTable rows={classes} total={metrics.total} label="Classe" />
            </> : <p>Aguardando valores das posições.</p>}
        </section>
        <MarketOverview />
    </div>;
}
