import type { Asset, Portfolio } from './dashboardUtils';
import { assetValue } from './portfolioMath';

export const MACRO_CLASSES = [
    { id: 'renda_fixa', label: 'Renda fixa e Tesouro' },
    { id: 'acoes_br', label: 'Ações e ETFs BR' },
    { id: 'exterior', label: 'Exterior' },
    { id: 'imobiliario', label: 'Imobiliário' },
    { id: 'alternativos', label: 'Outros investimentos' },
    { id: 'cripto', label: 'Cripto' },
    { id: 'caixa', label: 'Caixa' }
] as const;

export type MacroClass = typeof MACRO_CLASSES[number]['id'];
export type AllocationTargets = Record<MacroClass, number>;
export type AssetMetadata = Record<string, {
    cryptoPercent?: number;
    usdPercent?: number;
    underlying?: string;
    foreignPercent?: number;
    currency?: 'BRL' | 'USD' | 'EUR' | 'OUTRA';
    expenseRatio?: number;
    liquidityDays?: number;
    issuer?: string;
    incomeType?: 'fixed' | 'variable';
    fgcEligible?: boolean;
    fgcGroup?: string;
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
    if (['renda_fixa', 'tesouro', 'bonds'].includes(category)) return 'renda_fixa';
    if (['acoes', 'etfs'].includes(category)) return 'acoes_br';
    if (['acoes_internacionais', 'etfs_internacional'].includes(category)) return 'exterior';
    if (['fiis', 'imoveis'].includes(category)) return 'imobiliario';
    if (category === 'cripto') return 'cripto';
    if (category === 'caixa') return 'caixa';
    return 'alternativos';
};

export function categoryExposure(category?: string): Partial<Pick<AssetMetadata[string], 'foreignPercent' | 'usdPercent' | 'cryptoPercent'>> {
    if (category === 'bonds') return { foreignPercent: 100, cryptoPercent: 0 };
    if (category === 'etfs_internacional') return { foreignPercent: 100, usdPercent: 100 };
    return {};
}

export const assetKey = (category: string, asset: Asset) => `${category}|${asset.ticker.trim().toUpperCase()}`;

export function analyzePortfolio(portfolio: Portfolio, metadata: AssetMetadata) {
    const positions = Object.entries(portfolio.ativos).flatMap(([category, assets]) =>
        (assets || []).map(asset => ({ ...asset, category, value: assetValue(asset) }))
    );
    const total = positions.reduce((sum, asset) => sum + asset.value, 0);
    const macroValues = Object.fromEntries(MACRO_CLASSES.map(item => [item.id, 0])) as Record<MacroClass, number>;
    const byTicker = new Map<string, number>();
    const exposureMaps = { fixed: new Map<string, number>(), variable: new Map<string, number>(), international: new Map<string, number>(), crypto: new Map<string, number>(), usd: new Map<string, number>() };
    const fgcGroups = new Map<string, number>();
    let fgcUnknown = 0;
    let incomeUnknown = 0;
    const byIssuer = new Map<string, number>();
    const byInstitution = new Map<string, number>();
    const bySector = new Map<string, number>();
    const byCurrency = new Map<string, number>();
    let usdValue = 0;
    let usdCovered = 0;
    let internationalFixedIncome = 0;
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
        const base = macroForCategory(category);
        const fixed = categoryExposure(category);
        const usd = fixed.usdPercent ?? detail.usdPercent;
        const abroad = fixed.foreignPercent ?? detail.foreignPercent ?? (base === 'exterior' ? 100 : 0);
        const crypto = fixed.cryptoPercent ?? detail.cryptoPercent ?? (base === 'cripto' ? 100 : 0);
        const cryptoValue = value * crypto / 100;
        const foreignValue = value * abroad / 100;
        // A position may be both crypto and foreign. Economic classes must sum to NAV.
        const otherForeign = category === 'bonds' ? 0 : Math.min(value - cryptoValue, foreignValue);
        const residual = base === 'exterior' || base === 'cripto' ? 'alternativos' : base;
        macroValues.cripto += cryptoValue;
        macroValues.exterior += otherForeign;
        macroValues[residual] += value - cryptoValue - otherForeign;
        if (category === 'bonds') internationalFixedIncome += foreignValue;
        if (base === 'exterior' || category === 'bonds') directForeign += foreignValue;
        else indirectForeign += foreignValue;
        if (['etfs', 'fundos'].includes(category) && detail.foreignPercent === undefined) unknownLookthrough += value;
        if (usd !== undefined) {
            usdValue += value * usd / 100;
            usdCovered += value;
        }
        const ticker = asset.ticker?.trim().toUpperCase() || 'SEM IDENTIFICAÇÃO';
        const addExposure = (map: Map<string, number>, amount: number) => {
            if (amount > 0) map.set(ticker, (map.get(ticker) || 0) + amount);
        };
        const nonCrypto = value - cryptoValue;
        const pooled = ['etfs', 'etfs_internacional', 'fundos'].includes(category);
        if (base === 'renda_fixa' || (pooled && detail.incomeType === 'fixed')) {
            addExposure(exposureMaps.fixed, nonCrypto);
        } else if (['acoes', 'acoes_internacionais', 'fiis'].includes(category) || (pooled && detail.incomeType === 'variable')) {
            addExposure(exposureMaps.variable, nonCrypto);
        } else if (pooled) {
            incomeUnknown += nonCrypto;
        }
        if (category === 'renda_fixa') {
            const group = detail.fgcGroup?.trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR');
            if (detail.fgcEligible && group) {
                fgcGroups.set(group, (fgcGroups.get(group) ?? 0) + value);
            } else if (detail.fgcEligible !== false) {
                fgcUnknown += value;
            }
        }
        addExposure(exposureMaps.international, foreignValue);
        addExposure(exposureMaps.crypto, cryptoValue);
        addExposure(exposureMaps.usd, value * (usd ?? 0) / 100);
        byTicker.set(ticker, (byTicker.get(ticker) || 0) + value);

        const institution = asset.Instituição?.trim();
        if (institution) byInstitution.set(institution, (byInstitution.get(institution) || 0) + value);
        const issuer = detail.issuer?.trim() || asset.Emissor?.trim();
        if (issuer) byIssuer.set(issuer, (byIssuer.get(issuer) || 0) + value);
        else if (['renda_fixa', 'tesouro', 'coe', 'bonds'].includes(category)) issuerUnknownValue += value;
        const sector = detail.sector?.trim() || asset.setor?.trim();
        if (sector && sector !== 'Outros') bySector.set(sector, (bySector.get(sector) || 0) + value);
        else if (['acoes', 'acoes_internacionais', 'etfs', 'etfs_internacional', 'fiis', 'fundos'].includes(category)) sectorUnknownValue += value;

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
        macroValues, usdValue, usdCovered,
        topAssets: sortValues(byTicker),
        incomeUnknown, fgcGroups, fgcUnknown,
        exposureHoldings: {
            fixed: sortValues(exposureMaps.fixed),
            variable: sortValues(exposureMaps.variable),
            international: sortValues(exposureMaps.international),
            crypto: sortValues(exposureMaps.crypto),
            usd: sortValues(exposureMaps.usd)
        },
        issuers: sortValues(byIssuer),
        institutions: sortValues(byInstitution),
        sectors: sortValues(bySector),
        currencies: sortValues(byCurrency),
        internationalFixedIncome, directForeign,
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

export function exposureRows(metrics: ReturnType<typeof analyzePortfolio>) {
    const sum = (id: 'fixed' | 'variable') => metrics.exposureHoldings[id].reduce((n, item) => n + item.value, 0);
    return [
        { id: 'usd', label: 'Exposição ao dólar', title: 'Carteira exposta ao dólar', value: metrics.usdCovered > 0 ? metrics.usdValue : null },
        { id: 'fixed', label: 'Renda fixa', title: 'Carteira de renda fixa', value: sum('fixed') },
        { id: 'international', label: 'Exposição internacional', title: 'Carteira internacional', value: metrics.directForeign + metrics.indirectForeign },
        { id: 'crypto', label: 'Exposição a cripto', title: 'Carteira cripto', value: metrics.macroValues.cripto },
        { id: 'variable', label: 'Renda variável', title: 'Carteira de renda variável', value: sum('variable') }
    ] as const;
}
