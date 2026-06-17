import { motion } from "framer-motion";
import AnimatedImage from "./AnimatedImage";
import Button from "./Button";
import { brand, images, productHighlights } from "../data/siteData";

export default function HeroSection() {
  return (
    <section className="hero-section">
      <div className="hero-bg" />
      <div className="container hero-grid">
        <motion.div
          className="hero-copy"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65 }}
        >
          <span className="eyebrow">The ultimate nutrition blueprint</span>
          <h1>
            Master your nutrition. <span>Build your best physique.</span>
          </h1>
          <p>
            A science-based eBook for fat loss, muscle growth, and consistent meal structure from coach {brand.name}.
          </p>
          <div className="hero-buttons">
            <Button to="/checkout">Buy the eBook</Button>
            <Button to="/ebook" variant="secondary">Preview Inside</Button>
          </div>
          <div className="hero-pills">
            {productHighlights.slice(0, 3).map((item) => <span key={item}>{item}</span>)}
          </div>
        </motion.div>
        <motion.div
          className="hero-media"
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.7, delay: 0.1 }}
        >
          <AnimatedImage src={images.hero} alt="Moataz Hafez coach portrait" floating tilt />
        </motion.div>
      </div>
    </section>
  );
}
