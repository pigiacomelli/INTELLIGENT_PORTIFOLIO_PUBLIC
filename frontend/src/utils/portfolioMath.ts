export const assetValue = (asset: { 'Valor Atualizado'?: number | null }): number => {
    const value = Number(asset['Valor Atualizado']);
    return Number.isFinite(value) && value > 0 ? value : 0;
};
