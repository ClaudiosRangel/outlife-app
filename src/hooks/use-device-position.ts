// Posição atual do aparelho (uma leitura ao abrir a tela + atualização leve).
// Não depende do compartilhamento de localização: serve só para centralizar o
// mapa em quem está usando o app.
import { useEffect, useState } from "react";

export type DevicePosition = { lat: number; lng: number; accuracy: number | null };

export function useDevicePosition(): DevicePosition | null {
  const [pos, setPos] = useState<DevicePosition | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    let cancelled = false;
    const onPos = (p: GeolocationPosition) => {
      if (cancelled) return;
      setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null });
    };
    // 1ª leitura rápida (pode vir do cache do sistema), depois uma precisa.
    navigator.geolocation.getCurrentPosition(onPos, () => {}, {
      enableHighAccuracy: false,
      timeout: 8_000,
      maximumAge: 5 * 60_000,
    });
    navigator.geolocation.getCurrentPosition(onPos, () => {}, {
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: 30_000,
    });
    const timer = setInterval(() => {
      navigator.geolocation.getCurrentPosition(onPos, () => {}, {
        enableHighAccuracy: true,
        timeout: 20_000,
        maximumAge: 30_000,
      });
    }, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return pos;
}
