
export type ThemeType = 'noir' | 'parchment' | 'terminal' | 'modern' | 'custom';
export type ConversionMode = 'pages' | 'paragraphs';

export interface TwinePassage {
  id: number;
  name: string;
  content: string;
  tags: string[];
  omitted: boolean;
}

export interface EpubContent {
  title: string;
  author: string;
  passages: TwinePassage[];
  footnotes: Record<number, string>; // ID de nota -> Texto de la nota
  images: string[];
}

export interface AppConfig {
  theme: ThemeType;
  customCss: string;
  imageMappings: Record<string, string>;
  features: {
    useMenu: boolean;
    useSaveSystem: boolean;
  };
}

export interface ProcessingStatus {
  step: 'mode_selection' | 'idle' | 'unzipping' | 'processing' | 'complete' | 'error';
  message: string;
}
