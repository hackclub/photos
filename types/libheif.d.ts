declare module "libheif-js/libheif-wasm/libheif-bundle.mjs" {
  interface HeifImage {
    is_primary(): boolean;
    get_width(): number;
    get_height(): number;
    display(
      target: ImageData,
      callback: (result: ImageData | null) => void,
    ): void;
  }

  export default function createLibheif(): Promise<{
    HeifDecoder: new () => { decode(input: Uint8Array): HeifImage[] };
  }>;
}
