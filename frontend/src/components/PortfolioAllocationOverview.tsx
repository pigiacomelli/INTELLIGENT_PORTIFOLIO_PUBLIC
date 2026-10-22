import { useState } from 'react';
import { CATEGORIES, COLORS } from '../utils/dashboardUtils';

type Allocation = { name: string; value: number };

interface PortfolioAllocationOverviewProps {
    allocations: Allocation[];
    total: number;
    indirectForeign: number;
    unknownLookthrough: number;
}

const INTERNATIONAL_CATEGORIES = ['acoes_internacionais', 'etfs_internacional', 'bonds'] as const;
const VISIBLE_CLASSES = 6;
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const percentNumber = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number, total: number) => `${percentNumber.format(total > 0 ? value / total * 100 : 0)}%`;
const categoryLabel = (id: string) => CATEGORIES.find(category => category.id === id)?.label || id.replace(/_/g, ' ');

export function PortfolioAllocationOverview({ allocations, total, indirectForeign, unknownLookthrough }: PortfolioAllocationOverviewProps) {
    const [showAll, setShowAll] = useState(false);
    const mainClasses = allocations.slice(0, VISIBLE_CLASSES);
    const otherClasses = allocations.slice(VISIBLE_CLASSES);
    const otherValue = otherClasses.reduce((sum, item) => sum + item.value, 0);
    const chartClasses = otherValue > 0 ? [...mainClasses, { name: 'Outras classes', value: otherValue }] : mainClasses;
    const allocationByCategory = new Map(allocations.map(item => [item.name, item.value]));
    const directInternational = INTERNATIONAL_CATEGORIES.reduce((sum, category) => sum + (allocationByCategory.get(category) || 0), 0);
    const internationalValue = directInternational + indirectForeign;
    const internationalShare = total > 0 ? internationalValue / total * 100 : 0;

    return (
        <div className="portfolio-allocation-overview">
            <section className="glass-card portfolio-allocation-card" aria-labelledby="allocation-overview-title">
                <div className="portfolio-allocation-card__heading">
                    <div>
                        <h3 id="allocation-overview-title">Alocação por classe</h3>
                        <p>Participação de cada classe no patrimônio total</p>
                    </div>
                    <span>{allocations.length} {allocations.length === 1 ? 'classe' : 'classes'}</span>
                </div>

                <div className="portfolio-allocation-stack" role="img" aria-label={`Distribuição das classes. Total: ${money.format(total)}`}>
                    {chartClasses.map((item, index) => (
                        <div
                            key={item.name}
                            className="portfolio-allocation-stack__segment"
                            style={{ width: `${item.value / (total || 1) * 100}%`, backgroundColor: item.name === 'Outras classes' ? 'var(--text-muted)' : COLORS[index % COLORS.length] }}
                            title={`${item.name === 'Outras classes' ? item.name : categoryLabel(item.name)}: ${money.format(item.value)} (${percent(item.value, total)})`}
                        />
                    ))}
                </div>

                <div className="portfolio-allocation-list">
                    {mainClasses.map((item, index) => (
                        <div className="portfolio-allocation-row" key={item.name}>
                            <span className="portfolio-allocation-row__swatch" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                            <span className="portfolio-allocation-row__label">{categoryLabel(item.name)}</span>
                            <strong>{percent(item.value, total)}</strong>
                            <span className="portfolio-allocation-row__value">{money.format(item.value)}</span>
                        </div>
                    ))}
                    {otherValue > 0 && (
                        <>
                            <button
                                type="button"
                                className="portfolio-allocation-row portfolio-allocation-row--expand"
                                aria-expanded={showAll}
                                onClick={() => setShowAll(value => !value)}
                            >
                                <span className="portfolio-allocation-row__swatch portfolio-allocation-row__swatch--other" />
                                <span className="portfolio-allocation-row__label">Outras classes <small>({otherClasses.length}) {showAll ? '▴' : '▾'}</small></span>
                                <strong>{percent(otherValue, total)}</strong>
                                <span className="portfolio-allocation-row__value">{money.format(otherValue)}</span>
                            </button>
                            {showAll && otherClasses.map(item => (
                                <div className="portfolio-allocation-row portfolio-allocation-row--detail" key={item.name}>
                                    <span className="portfolio-allocation-row__swatch portfolio-allocation-row__swatch--other" />
                                    <span className="portfolio-allocation-row__label">{categoryLabel(item.name)}</span>
                                    <strong>{percent(item.value, total)}</strong>
                                    <span className="portfolio-allocation-row__value">{money.format(item.value)}</span>
                                </div>
                            ))}
                        </>
                    )}
                </div>
            </section>

            <section className="glass-card portfolio-exposure-card" aria-labelledby="international-exposure-title">
                <div className="portfolio-exposure-card__heading">
                    <h3 id="international-exposure-title">Exposição internacional</h3>
                    <p>Exposição direta e indireta identificada</p>
                </div>
                <div className="portfolio-exposure-card__summary">
                    <strong>{percent(internationalValue, total)}</strong>
                    <span>{money.format(internationalValue)}</span>
                </div>
                <div className="portfolio-exposure-meter" role="img" aria-label={`Exposição internacional: ${percent(internationalValue, total)} do patrimônio`}>
                    <div style={{ width: `${internationalShare}%` }} />
                </div>
                <div className="portfolio-exposure-card__breakdown">
                    {INTERNATIONAL_CATEGORIES.map(category => (
                        <div key={category}>
                            <span>{categoryLabel(category)}</span>
                            <strong>{percent(allocationByCategory.get(category) || 0, total)}</strong>
                        </div>
                    ))}
                    {indirectForeign > 0 && <div><span>Fundos e ETFs BR · indireta</span><strong>{percent(indirectForeign, total)}</strong></div>}
                </div>
                <p className="portfolio-exposure-card__note">{unknownLookthrough > 0 ? `${money.format(unknownLookthrough)} em fundos e ETFs BR sem classificação da carteira subjacente. A exposição real pode ser maior.` : 'Fundos e ETFs BR classificados foram incluídos conforme os dados informados.'}</p>
            </section>
        </div>
    );
}
