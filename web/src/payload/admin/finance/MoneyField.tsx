"use client";

import { FieldDescription, FieldError, FieldLabel, useField } from "@payloadcms/ui";
import { mergeFieldStyles } from "@payloadcms/ui/shared";
import type { NumberFieldClientProps } from "payload";
import { useState } from "react";
import { BASE, CURRENCIES, formatAmount, parseAmount } from "../../finance/money";
import styles from "./finance.module.css";

/** Un monto que se escribe como 150,000.00 y se guarda en centavos. */
export function MoneyField({ field, path }: NumberFieldClientProps) {
  const { value, setValue, showError } = useField<number | null>({ path });
  const [text, setText] = useState(value ? formatAmount(value) : "");
  const id = `field-${path.replace(/\./g, "__")}`;
  return (
    <div className="field-type number" style={mergeFieldStyles(field)}>
      <FieldLabel htmlFor={id} label={field.label} path={path} />
      <div className="field-type__wrap">
        <FieldError path={path} showError={showError} />
        <div className={styles.field}>
          <span className={styles.money}>
            <span aria-hidden="true">{CURRENCIES[BASE].symbol}</span>
            <input
              id={id}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={text}
              onChange={(e) => {
                const written = e.currentTarget.value;
                setText(written);
                // Lo que no se entiende se manda como −1: la ficha avisa en vez de guardar otra cosa
                setValue(written.trim() ? (parseAmount(written) ?? -1) : null);
              }}
              onBlur={() => value && value > 0 && setText(formatAmount(value))}
            />
          </span>
        </div>
      </div>
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  );
}
