// @ts-check
/**
 * 终端表格与字段渲染。
 *
 * 说明：宽度按字符串长度（UTF-16 code unit）计算，因此中文等宽字符会略微错位，
 * 这是有意的取舍——骨架阶段不引入第三方表格库。需要对齐时可传入 ASCII 内容。
 */

/** 列与列之间的间隔空格数。 */
const COLUMN_GAP = "  ";

/**
 * 渲染一个简单表格。
 *
 * @param {string[]} headers 表头
 * @param {string[][]} rows 数据行（每行长度与表头一致）
 * @returns {string} 表格文本（不含结尾换行）
 */
export function renderTable(headers, rows)
{
    const columnCount = headers.length;
    /** @type {number[]} */
    const widths = headers.map((header) => header.length);

    for (const row of rows)
    {
        for (let column = 0; column < columnCount; column += 1)
        {
            const cell = row[column] ?? "";
            widths[column] = Math.max(widths[column], cell.length);
        }
    }

    /** @type {string[]} */
    const lines = [];
    lines.push(joinRow(headers, widths));
    lines.push(widths.map((width) => "-".repeat(width)).join(COLUMN_GAP));

    for (const row of rows)
    {
        lines.push(joinRow(row, widths));
    }

    return lines.join("\n");
}

/**
 * 把一行单元格按列宽补齐后拼接。
 *
 * @param {string[]} cells 单元格
 * @param {number[]} widths 列宽
 * @returns {string} 拼接后的一行
 */
function joinRow(cells, widths)
{
    const parts = widths.map((width, column) => (cells[column] ?? "").padEnd(width));
    return parts.join(COLUMN_GAP).trimEnd();
}

/**
 * 渲染"键: 值"列表。
 *
 * @param {Array<[string, string]>} entries 键值对
 * @returns {string} 文本
 */
export function renderFields(entries)
{
    const width = Math.max(...entries.map(([key]) => key.length));
    return entries
        .map(([key, value]) => `${key.padEnd(width)} : ${value}`)
        .join("\n");
}
