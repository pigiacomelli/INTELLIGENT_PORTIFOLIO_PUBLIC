import type { Asset, Portfolio } from './dashboardUtils';
import { analyzePortfolio, assetKey, type AssetMetadata } from './portfolioAnalysis';

export type ContributionLine = { key: string; amount: string };

// Accept Brazilian currency notation, and a decimal point when followed by one or two digits.
function parseCents(input: string) {
    const raw = input.trim();
    const brazilian = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw);
    if (!brazilian && !/^\d+\.\d{1,2}$/.test(raw)) return NaN;
    const [whole, fraction = ''] = brazilian ? raw.replaceAll('.', '').split(',') : raw.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function simulateContribution(portfolio: Portfolio, metadata: AssetMetadata, lines: ContributionLine[]) {
    const choices = new Map<string, { category: string; asset: Asset }>();
    for (const [category, assets] of Object.entries(portfolio.ativos)) {
        for (const asset of assets) choices.set(assetKey(category, asset), { category, asset });
    }
    const additions: Portfolio['ativos'] = {};
    let cents = 0;
    for (const line of lines) {
        if (!line.key && !line.amount.trim()) continue;
        const selected = choices.get(line.key);
        if (!selected) return { error: 'Selecione o ativo de cada parcela.' };
        const value = parseCents(line.amount);
        if (!Number.isSafeInteger(value) || value <= 0 || !Number.isSafeInteger(cents + value)) {
            return { error: 'Informe um valor positivo em reais por parcela, com até duas casas decimais.' };
        }
        cents += value;
        (additions[selected.category] ??= []).push({ ...selected.asset, 'Valor Atualizado': value / 100 });
    }
    if (!cents) return {};
    const ativos = { ...portfolio.ativos };
    for (const [category, assets] of Object.entries(additions)) {
        ativos[category] = [...ativos[category], ...assets];
    }
    return { amount: cents / 100, projected: analyzePortfolio({ ...portfolio, ativos }, metadata) };
}
