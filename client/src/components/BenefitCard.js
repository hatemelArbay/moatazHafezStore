import { motion } from "framer-motion";

export default function BenefitCard({ item, index }) {
  return (
    <motion.article
      className="glass-card benefit-card"
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.45, delay: index * 0.06 }}
      whileHover={{ y: -8 }}
    >
      <span className="card-icon">{String(index + 1).padStart(2, "0")}</span>
      <h3>{item.title}</h3>
      <p>{item.text}</p>
    </motion.article>
  );
}
