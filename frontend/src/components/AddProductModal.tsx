import { useState } from 'react';
import type { FormEvent, ChangeEvent } from 'react';
import { useBoutique } from '../context';
import { CATEGORIES } from '../data/mockProducts';
import { X, Plus, Upload } from 'lucide-react';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL'];

export const AddProductModal: React.FC<AddProductModalProps> = ({ isOpen, onClose }) => {
  const { addProduct, uploadProductImage, showToast } = useBoutique();

  const [name, setName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[1] || 'Outerwear');
  const [basePrice, setBasePrice] = useState<number>(2499);
  const [discountPercentage, setDiscountPercentage] = useState<number>(0);
  const [fabric, setFabric] = useState('Premium Tailored Fabric');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState(
    'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=800&q=80'
  );
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [sizeStocks, setSizeStocks] = useState<Record<string, number>>({
    S: 10,
    M: 10,
    L: 10,
    XL: 10,
  });

  if (!isOpen) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const publicUrl = await uploadProductImage(file);
      setImageUrl(publicUrl);
      showToast('Outfit photo uploaded to Supabase Storage', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image upload failed', 'info');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSubmitting || isUploading) return;

    setIsSubmitting(true);
    try {
      const sizes = DEFAULT_SIZES.map((sizeLabel) => ({
        sizeLabel,
        stockQty: Math.max(0, Number(sizeStocks[sizeLabel] ?? 0)),
      }));

      await addProduct({
        name: name.trim(),
        category,
        basePrice: Number(basePrice) || 499,
        discountPercentage: Number(discountPercentage) || 0,
        fabric: fabric.trim() || 'Premium Tailored Fabric',
        description:
          description.trim() ||
          'Handcrafted boutique piece tailored for comfort and everyday wear.',
        imageUrl: imageUrl.trim(),
        inStock: sizes.some((s) => s.stockQty > 0),
      });

      setName('');
      setDescription('');
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white max-w-lg w-full rounded-md shadow-2xl border border-stone-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-stone-800" />
            <h3 className="font-serif text-lg font-medium text-stone-900">Add New Boutique Piece</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-stone-400 hover:text-stone-700 p-1"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
              Garment Title *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Handloom Linen Co-ord Set"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800 bg-white cursor-pointer"
              >
                {CATEGORIES.filter((c) => c !== 'All Collections').map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
                Base Price (₹ INR) *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={basePrice}
                onChange={(e) => setBasePrice(Number(e.target.value))}
                className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
                Initial Discount (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={discountPercentage}
                onChange={(e) => setDiscountPercentage(Number(e.target.value))}
                className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800 font-mono"
              />
            </div>

            <div>
              <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
                Fabric / Material
              </label>
              <input
                type="text"
                value={fabric}
                onChange={(e) => setFabric(e.target.value)}
                placeholder="e.g. Pure Mulberry Silk"
                className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800"
              />
            </div>
          </div>

          {/* Per-Size Initial Stock */}
          <div>
            <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1.5">
              Size Stock Quantities
            </label>
            <div className="grid grid-cols-4 gap-2">
              {DEFAULT_SIZES.map((sz) => (
                <div key={sz} className="border border-stone-200 rounded p-2 bg-stone-50">
                  <span className="block text-[10px] font-bold text-stone-700 mb-1">{sz}</span>
                  <input
                    type="number"
                    min="0"
                    value={sizeStocks[sz] ?? 0}
                    onChange={(e) =>
                      setSizeStocks((prev) => ({
                        ...prev,
                        [sz]: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-2 py-1 border border-stone-300 rounded bg-white font-mono text-stone-900 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Upload Outfit Photo to Supabase Storage or Paste URL */}
          <div>
            <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
              Outfit Photo (Upload or URL)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-stone-300 rounded bg-stone-100 hover:bg-stone-200 text-stone-800 font-medium cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploading ? 'Uploading...' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  disabled={isUploading}
                  className="hidden"
                />
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800 text-[11px]"
              />
            </div>
          </div>

          <div>
            <label className="block text-stone-700 uppercase tracking-wider font-semibold mb-1">
              Description & Fit Details
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe fit, length, occasion, and care instructions..."
              className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-800"
            />
          </div>

          <div className="pt-4 border-t border-stone-200 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-stone-600 hover:text-stone-900 font-medium uppercase tracking-wider"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUploading || isSubmitting}
              className="px-5 py-2 bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 font-medium uppercase tracking-wider rounded shadow-xs"
            >
              {isSubmitting ? 'Saving...' : 'Add to Catalog'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
