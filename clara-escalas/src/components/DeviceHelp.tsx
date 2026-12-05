import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Check,
  Download,
  HardDrive,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { requestPersistentStorage } from "../data/db";
import {
  getInstallation,
  subscribeInstallation,
  updateInstallation,
} from "./installation";
import "./device-help.css";

type StorageStatus =
  "idle" | "working" | "granted" | "not-granted" | "unsupported";

export default function DeviceHelp() {
  const install = useSyncExternalStore(subscribeInstallation, getInstallation);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>("idle");
  const [installing, setInstalling] = useState(false);
  const [installMessage, setInstallMessage] = useState("");
  const host = window.location.hostname;
  const localAddress =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "[::1]" ||
    /^127\./.test(host);
  const secureAddress = window.location.protocol === "https:";

  useEffect(() => {
    let active = true;
    navigator.storage
      ?.persisted?.()
      .then((granted) => {
        if (active && granted) setStorageStatus("granted");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function protectStorage() {
    if (!navigator.storage?.persist) {
      setStorageStatus("unsupported");
      return;
    }
    setStorageStatus("working");
    const granted = await requestPersistentStorage();
    setStorageStatus(granted ? "granted" : "not-granted");
  }

  async function installApp() {
    const prompt = install.prompt;
    if (!prompt || installing) return;
    setInstalling(true);
    setInstallMessage("");
    updateInstallation({ ...getInstallation(), prompt: null });
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setInstallMessage(
        choice.outcome === "accepted"
          ? "Pedido aceito. Conclua a instalação indicada pelo navegador."
          : "Você pode instalar depois pelo menu do navegador.",
      );
    } catch {
      setInstallMessage(
        "Use o menu do navegador para adicionar o aplicativo à tela inicial.",
      );
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div className="device-help">
      <section
        className="device-help__card"
        aria-labelledby="device-storage-title"
      >
        <div className="device-help__heading">
          <span className="device-help__icon">
            <HardDrive size={21} aria-hidden="true" />
          </span>
          <div>
            <span className="device-help__eyebrow">SEU ESPAÇO DE TRABALHO</span>
            <h3 id="device-storage-title">Salvo neste dispositivo</h3>
          </div>
        </div>
        <p>
          A equipe, as escalas e o histórico são salvos automaticamente neste
          navegador. Volte pelo mesmo endereço e perfil do navegador para
          continuar.
        </p>
        <div className="device-help__detail">
          <strong>Cada cliente começa do seu jeito</strong>
          <p>
            Em outro dispositivo, a configuração é independente. Não há
            sincronização entre celulares ou clientes. No mesmo navegador e
            endereço, existe uma única configuração ativa.
          </p>
          <p>
            Ao recomeçar, você cadastra novamente a equipe e a escala inicial
            que orientam o restante do rodízio.
          </p>
        </div>
        <div className="device-help__footer">
          <button
            type="button"
            className="button secondary small"
            onClick={() => {
              void protectStorage();
            }}
            disabled={
              storageStatus === "working" || storageStatus === "granted"
            }
          >
            <ShieldCheck size={16} aria-hidden="true" />
            {storageStatus === "granted"
              ? "Proteção concedida"
              : storageStatus === "working"
                ? "Solicitando…"
                : "Proteger armazenamento"}
          </button>
          <p className="device-help__feedback" role="status">
            {storageStatus === "granted" &&
              "O navegador concedeu proteção contra limpeza automática. Ela não substitui um backup."}
            {storageStatus === "not-granted" &&
              "O navegador não concedeu a proteção agora. Os dados continuam locais; mantenha um backup atualizado."}
            {storageStatus === "unsupported" &&
              "Este navegador não oferece essa proteção. Mantenha um backup atualizado."}
          </p>
          <p className="device-help__note">
            Evite a aba anônima. Limpar os dados do navegador pode apagar sua
            configuração. Exporte backups regularmente e antes de trocar de
            aparelho.
          </p>
        </div>
      </section>

      <section
        className="device-help__card device-help__card--install"
        aria-labelledby="device-install-title"
      >
        <div className="device-help__heading">
          <span className="device-help__icon">
            <Smartphone size={21} aria-hidden="true" />
          </span>
          <div>
            <span className="device-help__eyebrow">SEMPRE À MÃO</span>
            <h3 id="device-install-title">CLARA na tela inicial</h3>
          </div>
        </div>
        <p>
          Abra a CLARA pelo ícone do celular. Cada cliente configura sua própria
          equipe, escala inicial e preferências no aparelho que usa.
        </p>
        {localAddress ? (
          <div className="device-help__detail">
            <strong>Você está usando um endereço local</strong>
            <p>
              Este endereço só funciona neste computador. Para usar nos
              celulares dos clientes, o aplicativo precisa de um endereço
              publicado com HTTPS.
            </p>
          </div>
        ) : !secureAddress ? (
          <div className="device-help__detail">
            <strong>É necessário um endereço seguro</strong>
            <p>
              Abra a versão publicada com HTTPS para instalar o aplicativo nos
              celulares.
            </p>
          </div>
        ) : (
          <div className="device-help__detail">
            <strong>Um endereço, configurações independentes</strong>
            <p>
              Cada cliente abre este endereço no próprio celular e faz a
              configuração inicial. Compartilhar o endereço não compartilha os
              dados.
            </p>
          </div>
        )}
        <div className="device-help__footer">
          {install.installed ? (
            <p className="device-help__installed">
              <Check size={16} aria-hidden="true" /> Aplicativo instalado neste
              dispositivo
            </p>
          ) : install.prompt || installing ? (
            <button
              type="button"
              className="button primary small"
              disabled={installing}
              onClick={() => {
                void installApp();
              }}
            >
              <Download size={16} aria-hidden="true" />
              {installing ? "Abrindo instalação…" : "Instalar aplicativo"}
            </button>
          ) : null}
          {!install.installed && (
            <div className="device-help__install-steps">
              <p>
                <strong>Android</strong> No menu do navegador, procure “Instalar
                aplicativo” ou “Adicionar à tela inicial”.
              </p>
              <p>
                <strong>iPhone e iPad</strong> No Safari, toque em Compartilhar
                e depois em “Adicionar à Tela de Início”.
              </p>
            </div>
          )}
          <p className="device-help__feedback" role="status">
            {!install.installed && installMessage}
          </p>
          <p className="device-help__note">
            A instalação depende do navegador. Instalar não cria uma conta nem
            uma cópia de segurança. Ao abrir pelo ícone, confira sua equipe
            antes de continuar.
          </p>
        </div>
      </section>
    </div>
  );
}
