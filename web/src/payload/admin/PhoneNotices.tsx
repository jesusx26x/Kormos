"use client";

import { toast } from "@payloadcms/ui";
import { useEffect, useState } from "react";
import { Ask, ErrorLine, useAction } from "./accessParts";
import styles from "./admin.module.css";
import { formatDateTime } from "./dates";
import { postUsers } from "./post";

type Phone = { id: number; label: string; createdAt: string; here: boolean };
type Data = { phones: Phone[]; publicKey: string; address: string; qr: string };

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const isPhone = () => isApple() || /Android|Mobi/.test(navigator.userAgent);
const canReceive = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const SCOPE = "/admin";
const currentSubscription = async () => (canReceive() ? ((await (await navigator.serviceWorker.getRegistration(SCOPE))?.pushManager.getSubscription()) ?? null) : null);
const toBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function fetchPhones() {
  const endpoint = (await currentSubscription().catch(() => null))?.endpoint;
  return postUsers<Data>("celulares/lista", { endpoint });
}

async function subscribe(publicKey: string) {
  // Lo primero: el navegador solo deja pedir permiso justo después de pulsar un botón
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Este celular tiene los avisos bloqueados para el panel. Permítelos en los ajustes de notificaciones del navegador y vuelve a intentarlo.");
  }
  await navigator.serviceWorker.register("/panel-avisos.js", { scope: SCOPE });
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = toBytes(publicKey);
  const previous = await pushManager.getSubscription();
  if (previous) {
    // Se aprovecha la que haya: puede ser también la de otra persona que usa este celular
    const used = new Uint8Array(previous.options.applicationServerKey ?? []);
    if (used.length === key.length && used.every((byte, i) => byte === key[i])) return previous;
    await previous.unsubscribe();
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Entrar aprobando un aviso en el celular en lugar de escribir el código. */
export function PhoneNotices() {
  const [data, setData] = useState<Data | null>(null);
  const [asking, setAsking] = useState<"add" | number | null>(null);
  const { error, busy, run, clear } = useAction();

  useEffect(() => {
    let current = true;
    fetchPhones().then(
      (d) => current && setData(d),
      () => {},
    );
    return () => {
      current = false;
    };
  }, []);
  if (!data) return null;

  const { phones, publicKey, qr, address } = data;
  const cancel = () => {
    setAsking(null);
    clear();
  };
  const finish = async (message: string) => {
    setAsking(null);
    toast.success(message);
    setData(await fetchPhones());
  };
  const add = (password: string, code: string) =>
    run(async () => {
      const subscription = await subscribe(publicKey);
      await finish((await postUsers<{ message: string }>("celulares/agregar", { password, code, subscription: subscription.toJSON() })).message);
    });
  const remove = (phone: Phone, password: string) =>
    run(async () => {
      const { message } = await postUsers<{ message: string }>("celulares/quitar", { id: phone.id, password });
      await finish(message);
    });

  return (
    <div className={styles.phones}>
      <h4>Aviso en el celular</h4>
      <p>
        {phones.length > 0
          ? "Al entrar te llega un aviso: lo tocas, escribes el número que ves en la pantalla y listo. El código sigue sirviendo si el aviso no llega."
          : "En lugar de escribir el código, recibe un aviso en el celular cada vez que entres y apruébalo desde ahí."}
      </p>
      {phones.length > 0 ? (
        <ul className={styles.phoneList}>
          {phones.map((phone) => (
            <li key={phone.id}>
              <span>
                {phone.label}
                {phone.here ? " · este celular" : ""}
                <small>Desde el {formatDateTime(phone.createdAt)}</small>
              </span>
              {asking === phone.id ? (
                <Ask kind="password" submit="Quitar" busy={busy} onCancel={cancel} onSubmit={(password) => void remove(phone, password)} />
              ) : (
                <button type="button" className={styles.linkButton} onClick={() => setAsking(phone.id)} aria-label={`Quitar ${phone.label}`}>
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {phones.some((p) => p.here) ? null : !isPhone() ? (
        <>
          <ol className={styles.steps}>
            <li>Escanea este código con la cámara de tu celular, o abre {address.replace(/^https?:\/\//, "")}.</li>
            <li>En iPhone, toca Compartir y «Agregar a inicio», y abre el panel desde ese icono.</li>
            <li>Entra con tu cuenta y, en esta misma parte, toca «Activar en este celular».</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen en línea, no hay nada que optimizar */}
          <img src={qr} alt="Código QR que abre tu cuenta en el celular" width={180} height={180} className={styles.qr} />
        </>
      ) : !canReceive() ? (
        isApple() ? (
          <ol className={styles.steps}>
            <li>En Safari, toca Compartir y luego «Agregar a inicio».</li>
            <li>Abre el panel desde el icono que aparece en tu pantalla.</li>
            <li>Entra con tu cuenta y vuelve a esta parte para activarlo.</li>
          </ol>
        ) : (
          <p>Este navegador no puede recibir los avisos. Abre el panel con Chrome.</p>
        )
      ) : asking === "add" ? (
        <Ask kind="password" withCode submit="Activar" busy={busy} onCancel={cancel} onSubmit={(password, code) => void add(password, code)} />
      ) : (
        <button type="button" className={styles.notifyButton} onClick={() => setAsking("add")}>
          Activar en este celular
        </button>
      )}
      {phones.length > 0 ? (
        <button
          type="button"
          className={styles.linkButton}
          disabled={busy}
          onClick={() => void run(async () => void toast.success((await postUsers<{ message: string }>("celulares/probar")).message))}
        >
          Enviar un aviso de prueba
        </button>
      ) : null}
      <ErrorLine error={error} />
    </div>
  );
}
