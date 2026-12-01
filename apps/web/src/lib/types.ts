import type { ColorToken } from './palette'

export type Category = {
  slug: string;
  name_th: string;
  name_en: string;
  color_token: ColorToken
}
export type Mood = {
  id: number;
  slug: string;
  name_th: string;
  name_en: string;
  valence?: number;
  arousal?: number;
  color_token?: ColorToken
}