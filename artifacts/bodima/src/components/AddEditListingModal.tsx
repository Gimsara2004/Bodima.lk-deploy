import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUpload } from '@workspace/object-storage-web';
import {
  useCreateListing,
  useUpdateListing,
  useAddListingImage,
  useDeleteListingImage,
  useGetListing,
  ListingDetail,
} from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { X, Upload, Trash2, Loader2, Star } from 'lucide-react';

interface AddEditListingModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  listingId?: number | null;
}

interface FormState {
  name: string;
  area: string;
  location: string;
  price: string;
  type: string;
  gender: string;
  desc: string;
  amenities: string;
  deposit_months: string;
  meals_included: boolean;
  wifi_included: boolean;
  available_from: string;
  badge: string;
}

const emptyForm: FormState = {
  name: '',
  area: '',
  location: '',
  price: '',
  type: 'Boarding House',
  gender: 'any',
  desc: '',
  amenities: '',
  deposit_months: '1',
  meals_included: false,
  wifi_included: false,
  available_from: '',
  badge: '',
};

interface PendingImage {
  id?: number;
  url: string;
  isPrimary: boolean;
  isNew: boolean;
}

export default function AddEditListingModal({ open, onClose, onSaved, listingId }: AddEditListingModalProps) {
  const isEditing = !!listingId;
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [removedImageIds, setRemovedImageIds] = useState<number[]>([]);

  const { data: existing } = useGetListing(listingId ?? 0, { query: { enabled: !!listingId && open } });

  const createListing = useCreateListing();
  const updateListing = useUpdateListing();
  const addListingImage = useAddListingImage();
  const deleteListingImage = useDeleteListingImage();
  const { uploadFile, isUploading } = useUpload();
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (isEditing && existing) {
      const l = existing as ListingDetail;
      setForm({
        name: l.name || '',
        area: l.area || '',
        location: l.location || '',
        price: String(l.price ?? ''),
        type: l.type || 'Boarding House',
        gender: l.gender || 'any',
        desc: l.desc || '',
        amenities: (l.amenities || []).join(', '),
        deposit_months: String(l.deposit_months ?? '1'),
        meals_included: !!l.meals_included,
        wifi_included: !!l.wifi_included,
        available_from: l.available_from ? l.available_from.slice(0, 10) : '',
        badge: l.badge || '',
      });
      setImages(
        (l.images || []).map((img) => ({ id: img.id, url: img.url, isPrimary: img.is_primary, isNew: false })),
      );
      setRemovedImageIds([]);
    } else if (!isEditing) {
      setForm(emptyForm);
      setImages([]);
      setRemovedImageIds([]);
    }
  }, [open, isEditing, existing]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      const res = await uploadFile(file);
      if (res) {
        const url = `/api/storage${res.objectPath}`;
        setImages((prev) => [...prev, { url, isPrimary: prev.length === 0, isNew: true }]);
      } else {
        toast({ title: 'Image upload failed', variant: 'destructive' });
      }
    }
  };

  const handleRemoveImage = (idx: number) => {
    setImages((prev) => {
      const img = prev[idx];
      if (img.id) setRemovedImageIds((r) => [...r, img.id!]);
      const next = prev.filter((_, i) => i !== idx);
      if (img.isPrimary && next.length > 0) next[0] = { ...next[0], isPrimary: true };
      return next;
    });
  };

  const handleSetPrimary = (idx: number) => {
    setImages((prev) => prev.map((img, i) => ({ ...img, isPrimary: i === idx })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.area || !form.location || !form.price || !form.desc) {
      toast({ title: 'Please fill in all required fields', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: form.name,
        area: form.area,
        location: form.location,
        price: parseInt(form.price, 10),
        type: form.type,
        gender: form.gender,
        desc: form.desc,
        amenities: form.amenities.split(',').map((a) => a.trim()).filter(Boolean),
        deposit_months: parseInt(form.deposit_months || '1', 10),
        meals_included: form.meals_included,
        wifi_included: form.wifi_included,
        available_from: form.available_from || undefined,
        badge: form.badge || null,
        img: images.find((i) => i.isPrimary)?.url || images[0]?.url,
      };

      let targetId = listingId;
      if (isEditing && listingId) {
        await updateListing.mutateAsync({ id: listingId, data: payload });
      } else {
        const created = await createListing.mutateAsync({ data: { ...payload, img: payload.img || '' } as any });
        targetId = created.id;
      }

      // Sync images
      for (const rid of removedImageIds) {
        await deleteListingImage.mutateAsync({ id: targetId!, imageId: rid });
      }
      for (const img of images) {
        if (img.isNew && targetId) {
          await addListingImage.mutateAsync({ id: targetId, data: { url: img.url, is_primary: img.isPrimary } });
        }
      }

      toast({ title: isEditing ? 'Listing updated' : 'Listing created' });
      onSaved();
      onClose();
    } catch (err) {
      toast({ title: 'Something went wrong', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ duration: 0.25, ease: [0.25, 0.8, 0.25, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        >
          <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <h2 className="text-xl font-serif font-bold text-[#1a3c5e]">
              {isEditing ? 'Edit Listing' : 'Add New Listing'}
            </h2>
            <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            {/* Images */}
            <div>
              <label className="block text-sm font-bold text-[#2c3e50] mb-2">Photos</label>
              <div className="grid grid-cols-4 gap-3 mb-3">
                {images.map((img, idx) => (
                  <div key={img.url + idx} className="relative group aspect-square rounded-lg overflow-hidden border border-gray-200">
                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                    {img.isPrimary && (
                      <span className="absolute top-1 left-1 bg-[#e8a045] text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                        Cover
                      </span>
                    )}
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      {!img.isPrimary && (
                        <button type="button" onClick={() => handleSetPrimary(idx)} className="p-1.5 bg-white rounded-full text-[#1a3c5e]" title="Set as cover">
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button type="button" onClick={() => handleRemoveImage(idx)} className="p-1.5 bg-white rounded-full text-red-500" title="Remove">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <label className="aspect-square rounded-lg border-2 border-dashed border-gray-300 flex flex-col items-center justify-center cursor-pointer hover:border-[#e8a045] hover:bg-orange-50/50 transition-colors text-gray-400 hover:text-[#e8a045]">
                  {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
                  <span className="text-[10px] mt-1 font-medium">Add photo</span>
                  <input type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} disabled={isUploading} />
                </label>
              </div>
              <p className="text-xs text-gray-400">First photo (or the one marked Cover) is used as the listing's main image.</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Property Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Area *</label>
                <input required value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Full Location / Address *</label>
                <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Monthly Rent (Rs.) *</label>
                <input required type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Type</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none">
                  <option>Boarding House</option>
                  <option>Annex</option>
                  <option>Apartment</option>
                  <option>Hostel</option>
                  <option>Single Room</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Gender</label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none">
                  <option value="any">Any gender</option>
                  <option value="male">Boys only</option>
                  <option value="female">Girls only</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Deposit (months)</label>
                <input type="number" min={0} value={form.deposit_months} onChange={(e) => setForm({ ...form, deposit_months: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Available From</label>
                <input type="date" value={form.available_from} onChange={(e) => setForm({ ...form, available_from: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Badge (optional, e.g. "Hot Deal")</label>
                <input value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Amenities (comma separated)</label>
                <input value={form.amenities} onChange={(e) => setForm({ ...form, amenities: e.target.value })} placeholder="WiFi, Parking, Study Room" className="w-full h-11 px-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-bold text-[#2c3e50] mb-1">Description *</label>
                <textarea required value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} rows={4} className="w-full px-3 py-2 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[#e8a045] outline-none resize-none" />
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input type="checkbox" checked={form.meals_included} onChange={(e) => setForm({ ...form, meals_included: e.target.checked })} className="w-4 h-4 accent-[#e8a045]" />
                Meals included
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input type="checkbox" checked={form.wifi_included} onChange={(e) => setForm({ ...form, wifi_included: e.target.checked })} className="w-4 h-4 accent-[#e8a045]" />
                WiFi included
              </label>
            </div>

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} className="flex-1 py-3 rounded-lg border border-gray-200 font-bold text-gray-600 hover:bg-gray-50">
                Cancel
              </button>
              <button type="submit" disabled={isSaving} className="flex-1 btn-accent py-3 disabled:opacity-60 flex items-center justify-center gap-2">
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {isEditing ? 'Save Changes' : 'Create Listing'}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
