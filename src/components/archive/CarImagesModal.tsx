"use client";

import CarDocsModal from "./CarDocsModal";

interface CarImagesModalProps {
  isOpen: boolean;
  onClose: () => void;
  car: any | null;
  onUpdate?: () => void;
}

export default function CarImagesModal(props: CarImagesModalProps) {
  return <CarDocsModal {...props} initialMode="images" />;
}
