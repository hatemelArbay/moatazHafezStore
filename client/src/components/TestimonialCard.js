import { motion } from "framer-motion";

export default function TestimonialCard({ item, index }) {
  return (
    <motion.article
      className="glass-card testimonial-card"
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.45, delay: index * 0.08 }}
      whileHover={{ borderColor: "rgba(195,244,0,.55)" }}
    >
      <div className="stars">5/5</div>
      <p>"{item.quote}"</p>
      <div>
        <strong>{item.name}</strong>
        <span>{item.role}</span>
      </div>
    </motion.article>
  );
}
