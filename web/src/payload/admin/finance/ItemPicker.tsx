"use client";

import { useId, useRef, useState } from "react";
import type { CatalogItem } from "../../finance/catalogItems";
import { formatMoney } from "../../finance/money";
import styles from "./finance.module.css";

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

type Props = { items: CatalogItem[]; value: string; onType: (text: string) => void; onPick: (item: CatalogItem) => void };

/** Escoger del catálogo de la empresa, con su precio a la vista, o escribir algo que no está. */
export function ItemPicker({ items, value, onType, onPick }: Props) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** Se acaba de abrir: se muestra todo, aunque el campo ya tenga algo escrito */
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const words = typing ? plain(value).split(/\s+/).filter(Boolean) : [];
  const matches = (text: string) => words.every((w) => plain(text).includes(w));
  const byItsName = items.filter((i) => matches(i.name));
  // Lo que solo lo menciona en su descripción va después
  const shown = [...byItsName, ...items.filter((i) => !byItsName.includes(i) && matches(`${i.name} ${i.detail} ${i.group}`))];
  const groups = [...new Set(shown.map((i) => i.group))].map((group) => ({ group, items: shown.filter((i) => i.group === group) }));
  // El teclado recorre el mismo orden que se ve
  const ordered = groups.flatMap((g) => g.items);
  const visible = open && ordered.length > 0;

  const show = () => {
    setOpen(true);
    setTyping(false);
    setActive(-1);
  };
  const pick = (item: CatalogItem) => {
    onPick(item);
    setOpen(false);
  };
  const move = (step: number) => {
    if (!visible) return show();
    const next = (active + step + ordered.length + (active < 0 && step < 0 ? 1 : 0)) % ordered.length;
    setActive(next);
    list.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: "nearest", behavior: "instant" });
  };

  return (
    <div
      className={styles.picker}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label className={styles.field}>
        <span>Producto o servicio</span>
        <input
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-controls={id}
          aria-activedescendant={visible && active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          maxLength={200}
          placeholder={items.length > 0 ? "Escoge de la lista o escribe otro" : "Escribe qué se ofrece"}
          value={value}
          onFocus={show}
          onClick={() => (open ? undefined : show())}
          onChange={(e) => {
            onType(e.currentTarget.value);
            setOpen(true);
            setTyping(true);
            setActive(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            } else if (e.key === "Enter" && visible) {
              // Con la lista abierta, Enter escoge o la cierra: nunca guarda a medias
              e.preventDefault();
              if (active >= 0) pick(ordered[active]);
              else setOpen(false);
            } else if (e.key === "Escape" && open) {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        />
      </label>
      <div id={id} ref={list} role="listbox" aria-label="Lo que ofrece esta empresa" className={styles.options} hidden={!visible}>
        {groups.map(({ group, items: own }, g) => (
          <div key={group} role="group" aria-labelledby={`${id}-g${g}`}>
            <p id={`${id}-g${g}`}>{group}</p>
            {own.map((item) => {
              const index = ordered.indexOf(item);
              return (
                // El foco se queda en el campo (aria-activedescendant): por eso el toque no se lo quita
                <div key={`${item.name}-${index}`} id={`${id}-${index}`} role="option" aria-selected={index === active} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(item)}>
                  <span>
                    {item.name}
                    {item.detail ? <small>{item.detail}</small> : null}
                  </span>
                  <span>{item.price === null ? "Sin precio" : formatMoney(item.price, item.currency)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
