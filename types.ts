
export interface TwinePassage {
  id: number;
  name: string;
  content: string;
  tags: string[];
  omitted?: boolean;
}

export interface AudioTrack {
  name: string;
  url: string;
}

export interface EpubContent {
  title: string;
  author: string;
  passages: TwinePassage[];
  images: string[];
}

export type ThemeType = 'noir' | 'parchment' | 'terminal' | 'modern' | 'custom';

export interface AppConfig {
  theme: ThemeType;
  customCss: string;
  imageMappings: Record<string, string>;
  audioTracks: AudioTrack[];
  features: {
    useMenu: boolean;
    useAudio: boolean;
    useSaveSystem: boolean;
  };
}

export interface ProcessingStatus {
  step: 'idle' | 'unzipping' | 'parsing' | 'converting' | 'complete' | 'error';
  message: string;
}
