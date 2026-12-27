"use client";

import { useEffect } from "react";
import { App, message as staticMessage, notification as staticNotification } from "antd";
import type { MessageInstance } from "antd/es/message/interface";
import type { NotificationInstance } from "antd/es/notification/interface";
import type { HookAPI as ModalHookAPI } from "antd/es/modal/useModal";

let liveMessage: MessageInstance | null = null;
let liveNotification: NotificationInstance | null = null;
let liveModal: ModalHookAPI | null = null;

/**
 * Mounts inside Ant Design's `<App>` component so imperative feedback helpers
 * (`appMessage`, `appNotification`, `appModal`) always consume the live theme
 * and React context instead of triggering Ant Design v5 static-function warnings.
 */
export function AntdFeedbackBridge() {
  const { message, notification, modal } = App.useApp();

  useEffect(() => {
    liveMessage = message;
    liveNotification = notification;
    liveModal = modal;
    return () => {
      liveMessage = null;
      liveNotification = null;
      liveModal = null;
    };
  }, [message, notification, modal]);

  return null;
}

const getMessage = (): MessageInstance => liveMessage ?? staticMessage;
const getNotification = (): NotificationInstance =>
  liveNotification ?? staticNotification;

export const appMessage: MessageInstance = {
  success: (...args) => getMessage().success(...args),
  error: (...args) => getMessage().error(...args),
  info: (...args) => getMessage().info(...args),
  warning: (...args) => getMessage().warning(...args),
  loading: (...args) => getMessage().loading(...args),
  open: (...args) => getMessage().open(...args),
  destroy: (...args) => getMessage().destroy(...args),
};

export const appNotification: NotificationInstance = {
  success: (...args) => getNotification().success(...args),
  error: (...args) => getNotification().error(...args),
  info: (...args) => getNotification().info(...args),
  warning: (...args) => getNotification().warning(...args),
  open: (...args) => getNotification().open(...args),
  destroy: (...args) => getNotification().destroy(...args),
};

export function getAppModal(): ModalHookAPI | null {
  return liveModal;
}
