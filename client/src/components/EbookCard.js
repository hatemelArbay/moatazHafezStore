import Button from "./Button";
import EbookCover from "./EbookCover";
import { brand } from "../data/siteData";

export default function EbookCard() {
  return (
    <article className="glass-card ebook-card">
      <EbookCover compact />
      <div>
        <span className="eyebrow">Best seller</span>
        <h3>{brand.productName}</h3>
        <p>The complete blueprint for performance nutrition, macro tracking, and sustainable physique change.</p>
        <div className="price-row">
          <span>{brand.price}</span>
          <s>{brand.oldPrice}</s>
        </div>
        <Button to="/checkout" full>Buy Now</Button>
      </div>
    </article>
  );
}
