import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

type PublicImageKey =
  | "hero"
  | "about"
  | "services"
  | "projects"
  | "contractor"
  | "contact"
  | "projectCard1"
  | "projectCard2"
  | "projectCard3";

type PublicImage = {
  src: string;
  alt: string;
  objectPosition: string;
};

const imageDir = path.join(process.cwd(), "public", "assets", "images");
const rasterExtensions = [".avif", ".webp", ".jpg", ".jpeg", ".png"];
const fallbackImages: Record<PublicImageKey, string> = {
  hero: "hero-construction.svg",
  about: "about-construction.svg",
  services: "services-construction.svg",
  projects: "projects-construction.svg",
  contractor: "contractor-construction.svg",
  contact: "contact-construction.svg",
  projectCard1: "projects-construction.svg",
  projectCard2: "projects-construction.svg",
  projectCard3: "projects-construction.svg"
};

const preferredImages: Record<PublicImageKey, string[]> = {
  hero: ["hero-main.png"],
  about: ["01-steelfixer-on-ladder-beside-wall-cage.jpg"],
  services: ["04-workers-fixing-wall-reinforcement.jpg"],
  projects: ["03-crew-on-deck-curved-building.jpg"],
  contractor: ["02-crew-tying-slab-reinforcement.jpg"],
  contact: ["10-curved-building-with-slab-reinforcement.jpg"],
  projectCard1: ["06-wall-reinforcement-cage-under-skylight.jpg"],
  projectCard2: ["08-prefabricated-column-cages-on-site.jpg"],
  projectCard3: ["09-footing-cages-in-excavation-with-crane.jpg"]
};

const imageMeta: Record<PublicImageKey, { alt: string; objectPosition: string }> = {
  hero: {
    alt: "Premium Perth construction site with cranes and reinforcement work",
    objectPosition: "50% 50%"
  },
  about: {
    alt: "Still Partners steelfixer on a ladder beside a tall wall reinforcement cage on a Perth construction site",
    objectPosition: "65% 35%"
  },
  services: {
    alt: "Two workers fixing steel wall reinforcement next to formwork and a ladder on site",
    objectPosition: "60% 50%"
  },
  projects: {
    alt: "Reinforcement workers on a steel deck in front of a curved multi-storey building under construction",
    objectPosition: "50% 70%"
  },
  contractor: {
    alt: "Crew of steelfixers in hi-vis tying reinforcement mesh across a large concrete slab deck",
    objectPosition: "50% 50%"
  },
  contact: {
    alt: "Slab reinforcement cages in front of a curved multi-storey building at sunset",
    objectPosition: "50% 55%"
  },
  projectCard1: {
    alt: "Close view of a tied wall reinforcement cage with bent bars around a concrete column",
    objectPosition: "50% 50%"
  },
  projectCard2: {
    alt: "Prefabricated column reinforcement cages resting on trestles at a construction site",
    objectPosition: "50% 60%"
  },
  projectCard3: {
    alt: "Footing reinforcement cages laid in an excavated sand trench with a tower crane behind",
    objectPosition: "50% 50%"
  }
};

function listPublicImages() {
  if (!existsSync(imageDir)) {
    return [];
  }

  return readdirSync(imageDir).filter((file) => !file.startsWith("."));
}

function chooseImage(files: string[], key: PublicImageKey) {
  const preferred = preferredImages[key].find((file) => files.includes(file));

  if (preferred) {
    return `/assets/images/${preferred}`;
  }

  const matchingRaster = files.find((file) => {
    const lower = file.toLowerCase();
    return lower.includes(key) && rasterExtensions.some((extension) => lower.endsWith(extension));
  });

  const fallback = matchingRaster ?? fallbackImages[key];
  return `/assets/images/${fallback}`;
}

const files = listPublicImages();

function publicImage(key: PublicImageKey): PublicImage {
  return {
    src: chooseImage(files, key),
    alt: imageMeta[key].alt,
    objectPosition: imageMeta[key].objectPosition
  };
}

export const publicImages: Record<PublicImageKey, PublicImage> = {
  hero: publicImage("hero"),
  about: publicImage("about"),
  services: publicImage("services"),
  projects: publicImage("projects"),
  contractor: publicImage("contractor"),
  contact: publicImage("contact"),
  projectCard1: publicImage("projectCard1"),
  projectCard2: publicImage("projectCard2"),
  projectCard3: publicImage("projectCard3")
};
