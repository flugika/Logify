'use server'
import {
    getMyProfile as _getMyProfile,
    updateProfile as _updateProfile,
    changePassword as _changePassword,
    sendReauthCode as _sendReauthCode,
    listThemeClips as _listThemeClips,
} from './queries'

export async function getMyProfile() { return _getMyProfile() }
export async function updateProfile(...args: Parameters<typeof _updateProfile>) { return _updateProfile(...args) }
export async function changePassword(pw: string, nonce?: string) { return _changePassword(pw, nonce) }
export async function sendReauthCode() { return _sendReauthCode() }
export async function listThemeClips() { return _listThemeClips() }
