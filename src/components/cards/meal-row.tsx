import Image from "next/image";

export function MealImage({ src, width }: { src: string | null; width: number }) {
  const height = Math.round((width * 13) / 18);
  return src ? <Image src={src} alt="" width={width} height={height} /> : <span style={{ width, height }} />;
}
