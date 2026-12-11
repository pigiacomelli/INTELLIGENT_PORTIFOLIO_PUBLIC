import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseB3Workbook } from './b3Parser';

const workbookFromSheets = (sheets: Record<string, unknown[][]>) => {
    const workbook = XLSX.utils.book_new();
    Object.entries(sheets).forEach(([name, rows]) => {
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
    });
    return workbook;
};

describe('parseB3Workbook', () => {
    it('soma a posição disponível e a posição emprestada do doador', () => {
        const workbook = workbookFromSheets({
            ETF: [
                ['Produto', 'Instituição', 'Código de Negociação', 'Tipo', 'Quantidade', 'Preço de Fechamento', 'Valor Atualizado'],
                ['TEST11 - FUNDO DE ÍNDICE', 'CORRETORA A', 'TEST11', 'Internacional', 2, 10, 20]
            ],
            'Empréstimos': [
                ['Produto', 'Instituição', 'Natureza', 'Quantidade', 'Preço de Fechamento', 'Valor Atualizado'],
                ['TEST11 - FUNDO DE ÍNDICE', 'CORRETORA A', 'Doador', 3, 10, 30]
            ]
        });

        const result = parseB3Workbook(workbook);
        const etf = result.assets.find(asset => asset.ticker === 'TEST11.SA');

        expect(result.assets).toHaveLength(1);
        expect(etf).toMatchObject({
            category: 'etfs',
            Quantidade: 5,
            'Valor Atualizado': 50,
            'Instituição': 'CORRETORA A'
        });
        expect(etf?.precoUnitario).toBeCloseTo(10, 8);
        expect(result.warnings).toEqual([]);
    });

    it('inclui posição doadora isolada e ignora posição tomadora', () => {
        const workbook = workbookFromSheets({
            'Empréstimos': [
                ['Produto', 'Instituição', 'Natureza', 'Quantidade', 'Preço de Fechamento', 'Valor Atualizado'],
                ['ABCD3 - EMPRESA TESTE', 'CORRETORA A', 'Doador', 10, 20, 200],
                ['WXYZ4 - EMPRESA TESTE', 'CORRETORA A', 'Tomador', 5, 30, 150]
            ]
        });

        const result = parseB3Workbook(workbook);

        expect(result.assets).toHaveLength(1);
        expect(result.assets[0]).toMatchObject({ ticker: 'ABCD3.SA', Quantidade: 10 });
        expect(result.warnings).toContain('1 posição como tomador foi ignorada, pois representa ativo alugado de terceiros.');
    });

    it('preserva separadamente o mesmo ticker em instituições diferentes', () => {
        const workbook = workbookFromSheets({
            Acoes: [
                ['Produto', 'Instituição', 'Código de Negociação', 'Quantidade', 'Preço de Fechamento', 'Valor Atualizado'],
                ['TEST3 - EMPRESA TESTE', 'CORRETORA A', 'TEST3', 10, 10, 100],
                ['TEST3 - EMPRESA TESTE', 'CORRETORA B', 'TEST3', 20, 10, 200]
            ]
        });

        const result = parseB3Workbook(workbook);
        const positions = result.assets.filter(asset => asset.ticker === 'TEST3.SA');

        expect(positions).toHaveLength(2);
        expect(positions.map(asset => asset['Instituição']).sort()).toEqual(['CORRETORA A', 'CORRETORA B']);
        expect(positions.reduce((sum, asset) => sum + asset.Quantidade, 0)).toBe(30);
        expect(positions.reduce((sum, asset) => sum + (asset['Valor Atualizado'] || 0), 0)).toBeCloseTo(300, 8);
    });

    it('não confunde custo aplicado com valor atualizado do COE', () => {
        const workbook = workbookFromSheets({
            COE: [
                ['Produto', 'Instituição', 'Quantidade', 'Valor Aplicado', 'Valor Atualizado'],
                ['COE SEM VALOR', 'CORRETORA A', 100, 100, '-'],
                ['COE COM VALOR', 'CORRETORA A', 250, 250, 260]
            ]
        });

        const result = parseB3Workbook(workbook);

        expect(result.assets).toHaveLength(1);
        expect(result.assets[0]).toMatchObject({
            ticker: 'COE COM VALOR',
            category: 'coe',
            Quantidade: 260,
            precoUnitario: 1,
            'Valor Atualizado': 260
        });
        expect(result.warnings).toContain('1 posição sem valor atualizado foi ignorada. Confira a aba de origem.');
    });

    it('reconcilia os valores importados com o total de cada aba', () => {
        const workbook = workbookFromSheets({
            ETF: [
                ['Produto', 'Instituição', 'Quantidade', 'Valor Atualizado'],
                ['TEST11 - FUNDO DE ÍNDICE', 'CORRETORA A', 2, 20],
                ['Total'],
                [null, null, null, 20]
            ],
            'Renda Fixa': [
                ['Produto', 'Quantidade', 'Valor Atualizado CURVA', 'Valor Atualizado MTM'],
                ['CDB TESTE', 100, '-', 105],
                ['Total'],
                [null, null, null, 105]
            ]
        });

        const result = parseB3Workbook(workbook);
        expect(result.sheets.map(sheet => [sheet.importedValue, sheet.sourceTotal])).toEqual([[20, 20], [105, 105]]);
        expect(result.warnings).toEqual([]);
    });

    it('sinaliza diferença de total e não inventa valor de renda fixa pela quantidade', () => {
        const workbook = workbookFromSheets({
            'Renda Fixa': [
                ['Produto', 'Quantidade', 'Valor Atualizado CURVA'],
                ['CDB SEM VALOR', 100, '-'],
                ['CDB COM VALOR', 50, 55],
                ['Total'],
                [null, null, 155]
            ]
        });

        const result = parseB3Workbook(workbook);
        expect(result.assets).toHaveLength(1);
        expect(result.sheets[0]).toMatchObject({ rows: 2, imported: 1, ignored: 1, importedValue: 55, sourceTotal: 155 });
        expect(result.warnings).toContain('1 posição sem valor atualizado foi ignorada. Confira a aba de origem.');
        expect(result.warnings.some(warning => warning.includes('A aba Renda Fixa difere'))).toBe(true);
    });
});

it('reconhece as abas explícitas de bonds e ETFs internacionais', () => {
    const rows = [['Ticker', 'Quantidade', 'Valor Atualizado'], ['TEST', 2, 20]];
    const { assets } = parseB3Workbook(workbookFromSheets({ Bonds: rows, 'ETFs internacionais': rows }));
    expect(assets.map(a => [a.category, a.ticker]).sort()).toEqual([['bonds', 'TEST'], ['etfs_internacional', 'TEST']]);
});
