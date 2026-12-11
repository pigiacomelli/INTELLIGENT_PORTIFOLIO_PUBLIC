import { money, type analyzePortfolio } from '../utils/portfolioAnalysis';

type Metrics = ReturnType<typeof analyzePortfolio>;

export function FgcDistribution({ before, after }: { before: Metrics; after: Metrics }) {
    const groups = [...after.fgcGroups.entries()].sort((a, b) => b[1] - a[1]);
    if (!groups.length && !after.fgcUnknown) return null;
    return <section className="fgc-distribution">
        <h3>FGC por conglomerado</h3>
        <p>Saldos elegíveis cadastrados nesta carteira. Referência de R$ 250 mil por titular e conglomerado.</p>
        {after.fgcUnknown > 0 && <p className="analysis-note">Apuração parcial. {money(after.fgcUnknown)} em títulos ainda precisam de classificação ou de conglomerado em Alocação.</p>}
        {groups.length > 0 && <div className="simulation-scroll"><table className="holdings-table">
            <thead><tr><th>Conglomerado</th><th>Hoje</th>{before !== after && <th>Após aporte</th>}<th>Distância do limite</th></tr></thead>
            <tbody>{groups.map(([group, balance]) => {
                const remaining = (25000000 - Math.round(balance * 100)) / 100;
                return <tr key={group}><th scope="row">{group}</th><td>{money(before.fgcGroups.get(group) ?? 0)}</td>
                    {before !== after && <td>{money(balance)}</td>}
                    <td className={remaining < 0 ? 'analysis-error' : ''}>{remaining === 0 ? 'No limite' : money(Math.abs(remaining)) + (remaining > 0 ? ' de folga' : ' acima')}</td></tr>;
            })}</tbody></table></div>}
        <p className="analysis-note">Considere também saldos do mesmo titular fora desta carteira e rendimentos até a data de referência. O teto global de pagamentos é de R$ 1 milhão em quatro anos. <a href="https://www.fgc.org.br/pt-br/sobre-garantia-fgc" target="_blank" rel="noreferrer">Regra do FGC</a></p>
    </section>;
}
