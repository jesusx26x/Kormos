"use client";

import type { DefaultCellComponentProps } from "payload";
import { formatDay } from "../../finance/days";
import { formatMoney, type Currency } from "../../finance/money";
import { InvoiceStatePill, StatePill } from "./StatePill";

export const AmountCell = ({ cellData, rowData }: DefaultCellComponentProps) =>
  typeof cellData === "number" ? <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{formatMoney(cellData, (rowData?.currency as Currency) ?? "DOP")}</span> : null;

export const DayCell = ({ cellData }: DefaultCellComponentProps) => (typeof cellData === "string" ? <span style={{ whiteSpace: "nowrap" }}>{formatDay(cellData)}</span> : null);

export const StateCell = ({ cellData }: DefaultCellComponentProps) => (typeof cellData === "string" ? <StatePill state={cellData} /> : null);

export const InvoiceStateCell = ({ cellData }: DefaultCellComponentProps) => (typeof cellData === "string" ? <InvoiceStatePill state={cellData} /> : null);

export const ActiveCell = ({ cellData }: DefaultCellComponentProps) => <span>{cellData ? "Sí" : "No"}</span>;
