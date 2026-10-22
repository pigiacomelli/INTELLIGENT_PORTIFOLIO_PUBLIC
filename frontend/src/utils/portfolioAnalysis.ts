import type { Asset, Portfolio } from './dashboardUtils';
import { assetValue } from './portfolioMath';

export const MACRO_CLASSES = [
    { id: 'renda_fixa', label: 'Renda fixa e Tesouro' },
    { id: 'acoes_br', label: 'Ações e ETFs BR' },
    { id: 'exterior', label: 'Exterior direto' },
    { id: 'imobiliario', label: 'Imobiliário' },
    { id: 'alternativos', label: 'Fundos, COE e cripto' },
    { id: 'caixa', label: 'Caixa' }
] as const;

export type MacroClass = typeof MACRO_CLASSES[number]['id'];
export type AllocationTargets = Record<MacroClass, number>;
export type AssetMetadata = Record<string, {
    foreignPercent?: number;
    currency?: 'BRL' | 'USD' | 'EUR' | 'OUTRA';
    expenseRatio?: number;
    liquidityDays?: number;
    issuer?: string;
    sector?: string;
}>;
export type CashFlow = { id: number; date: string; type: 'aporte' | 'retirada'; amount: number };
export type PortfolioSnapshot = { date: string; totalValue: number };
export type AnalysisData = {
    targets: AllocationTargets | null;
    assetMetadata: AssetMetadata;
    cashFlows: CashFlow[];
    snapshots: PortfolioSnapshot[];
    flowsCompleteFrom: string | null;
};

export const EMPTY_ANALYSIS: AnalysisData = { targets: null, assetMetadata: {}, cashFlows: [], snapshots: [], flowsCompleteFrom: null };
export const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
export const percent = (value: number) => `${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)}%`;

export const macroForCategory = (category: string): MacroClass => {
    if (['renda_fixa', 'tesouro'].includes(category)) return 'renda_fixa';
    if (['acoes', 'etfs'].includes(category)) return 'acoes_br';
    if (['acoes_internacionais', 'etfs_internacional', 'bonds'].includes(category)) return 'exterior';
    if (['fiis', 'imoveis'].includes(category)) return 'imobiliario';
    if (category === 'caixa') return 'caixa';
    return 'alternativos';
};

export const assetKey = (category: string, asset: Asset) => `${category}|${asset.ticker.trim().toUpperCase()}`;

export function analyzePortfolio(portfolio: Portfolio, metadata: AssetMetadata) {
    const positions = Object.entries(portfolio.ativos).flatMap(([category, assets]) =>
        (assets || []).map(asset => ({ ...asset, category, value: assetValue(asset) }))
    );
    const total = positions.reduce((sum, asset) => sum + asset.value, 0);
    const macroValues = Object.fromEntries(MACRO_CLASSES.map(item => [item.id, 0])) as Record<MacroClass, number>;
    const byTicker = new Map<string, number>();
    const byIssuer = new Map<string, number>();
    const byInstitution = new Map<string, number>();
    const bySector = new Map<string, number>();
    const byCurrency = new Map<string, number>();
    let directForeign = 0;
    let indirectForeign = 0;
    let unknownLookthrough = 0;
    let classifiedCurrencyValue = 0;
    let knownFeeValue = 0;
    let estimatedAnnualFee = 0;
    let unquotedMarketValue = 0;
    let staleMarketValue = 0;
    let issuerUnknownValue = 0;
    let sectorUnknownValue = 0;
    const maturities: { ticker: string; value: number; date: string }[] = [];

    for (const asset of positions) {
        const value = asset.value;
        const category = asset.category;
        const detail = metadata[assetKey(category, asset)] || {};
        macroValues[macroForCategory(category)] += value;
        const ticker = asset.ticker?.trim().toUpperCase() || 'SEM IDENTIFICAÇÃO';
        byTicker.set(ticker, (byTicker.get(ticker) || 0) + value);

        const institution = asset.Instituição?.trim();
        if (institution) byInstitution.set(institution, (byInstitution.get(institution) || 0) + value);
        const issuer = detail.issuer?.trim() || asset.Emissor?.trim();
        if (issuer) byIssuer.set(issuer, (byIssuer.get(issuer) || 0) + value);
        else if (['renda_fixa', 'tesouro', 'coe', 'bonds'].includes(category)) issuerUnknownValue += value;
        const sector = detail.sector?.trim() || asset.setor?.trim();
        if (sector && sector !== 'Outros') bySector.set(sector, (bySector.get(sector) || 0) + value);
        else if (['acoes', 'acoes_internacionais', 'etfs', 'etfs_internacional', 'fiis', 'fundos'].includes(category)) sectorUnknownValue += value;

        const isDirectForeign = ['acoes_internacionais', 'etfs_internacional', 'bonds'].includes(category);
        if (isDirectForeign) directForeign += value;
        else if (['etfs', 'fundos'].includes(category)) {
            if (detail.foreignPercent === undefined) unknownLookthrough += value;
            else indirectForeign += value * detail.foreignPercent / 100;
        }

        if (detail.currency) {
            classifiedCurrencyValue += value;
            byCurrency.set(detail.currency, (byCurrency.get(detail.currency) || 0) + value);
        }
        if (detail.expenseRatio !== undefined) {
            knownFeeValue += value;
            estimatedAnnualFee += value * detail.expenseRatio / 100;
        }

        if (['acoes', 'fiis', 'etfs', 'etfs_internacional', 'cripto', 'acoes_internacionais', 'bonds'].includes(category)) {
            if (!asset.cotacaoAutomatica) unquotedMarketValue += value;
            else if (asset.cotacaoAtualizadaEm && Date.now() - new Date(asset.cotacaoAtualizadaEm).getTime() > 48 * 60 * 60 * 1000) staleMarketValue += value;
        }
        if (asset.vencimento && ['renda_fixa', 'tesouro', 'coe', 'bonds'].includes(category)) {
            const date = parseMaturity(asset.vencimento);
            if (date) maturities.push({ ticker, value, date });
        }
    }

    const sortValues = (values: Map<string, number>) => [...values].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    return {
        total,
        positions,
        macroValues,
        topAssets: sortValues(byTicker),
        issuers: sortValues(byIssuer),
        institutions: sortValues(byInstitution),
        sectors: sortValues(bySector),
        currencies: sortValues(byCurrency),
        directForeign,
        indirectForeign,
        unknownLookthrough,
        classifiedCurrencyValue,
        knownFeeValue,
        estimatedAnnualFee,
        unquotedMarketValue,
        staleMarketValue,
        issuerUnknownValue,
        sectorUnknownValue,
        maturities: maturities.sort((a, b) => a.date.localeCompare(b.date))
    };
}

function parseMaturity(raw: string): string | null {
    const match = raw.match(/^(\d{4}-\d{2}-\d{2})/) || raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) return null;
    const iso = match.length === 4 ? `${match[3]}-${match[2]}-${match[1]}` : match[1];
    const date = new Date(`${iso}T12:00:00Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

// Modified Dietz estimates a return when every external cash flow since the first
// snapshot has been recorded. Daily valuations do not provide intraday precision.
export function estimatedReturn(analysis: AnalysisData): number | null {
    const snapshots = [...analysis.snapshots].sort((a, b) => a.date.localeCompare(b.date));
    if (snapshots.length < 2 || !analysis.flowsCompleteFrom) return null;
    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];
    if (analysis.flowsCompleteFrom > first.date || first.date === last.date) return null;
    const startTime = Date.parse(`${first.date}T12:00:00Z`);
    const endTime = Date.parse(`${last.date}T12:00:00Z`);
    const period = endTime - startTime;
    if (!Number.isFinite(period) || period <= 0 || first.totalValue <= 0) return null;
    let netFlows = 0;
    let weightedFlows = 0;
    for (const flow of analysis.cashFlows) {
        if (flow.date <= first.date || flow.date > last.date) continue;
        const signed = flow.type === 'aporte' ? flow.amount : -flow.amount;
        const flowTime = Date.parse(`${flow.date}T12:00:00Z`);
        netFlows += signed;
        weightedFlows += signed * (endTime - flowTime) / period;
    }
    const denominator = first.totalValue + weightedFlows;
    if (denominator <= 0) return null;
    return (last.totalValue - first.totalValue - netFlows) / denominator * 100;
}
