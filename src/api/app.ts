// 앱 상태와 파일 관련 명령을 호출한다.
import { call } from './client';
import type { AppInfo, AppState } from './types';

export const getAppState = () => call<AppState>('get_app_state');

export const saveAppState = (input: AppState) => call<void>('save_app_state', input);

export const getAppInfo = () => call<AppInfo>('get_app_info');

export const exportDatabase = () => call<{ path: string } | null>('export_database');

export const openExternalUrl = (input: { url: string }) => call<void>('open_external_url', input);
