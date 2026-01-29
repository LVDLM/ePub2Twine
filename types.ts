
export interface TwinePassage {
  id: number;
  name: string;
  content: string;
  tags: string[];
  omitted?: boolean;
}

export interface EpubContent {
  storyId: string;
  title: string;
  author: string;
  passages: TwinePassage[];
  footnotes: Record<number, string>;
  images: string[];
}

export type ThemeType = 'noir' | 'parchment' | 'terminal' | 'modern' | 'custom';

export type ParsingMode = 'pages' | 'paragraphs';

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
  step: 'idle' | 'unzipping' | 'parsing' | 'converting' | 'complete' | 'error';
  message: string;
}
