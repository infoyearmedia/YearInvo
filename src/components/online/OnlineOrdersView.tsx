import React, { useState, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  OnlineOrder,
  OnlineOrderStatus,
  OnlineOrderItem,
  DeliveryPayer,
  OnlineCustomer,
  Product,
} from '../../types';
import {
  ShoppingBag,
  Plus,
  Search,
  Filter,
  Eye,
  CheckCircle2,
  Clock,
  Truck,
  Package,
  XCircle,
  RotateCcw,
  Printer,
  ChevronRight,
  MoreVertical,
  Edit2,
  Trash2,
  DollarSign,
  User,
  Users,
  Phone,
  MapPin,
  Calendar,
  AlertCircle,
  ArrowRight,
  Send,
  Download,
  X,
  Check,
  Building,
  UserPlus,
  Loader2,
  AlertTriangle,
} from 'lucide-react';

interface OnlineOrdersViewProps {
  initialFilter?: OnlineOrderStatus | 'All';
  onNavigateToTab?: (tab: string) => void;
}

export const OnlineOrdersView: React.FC<OnlineOrdersViewProps> = ({
  initialFilter = 'All',
  onNavigateToTab,
}) => {
  const {
    onlineOrders,
    onlineProducts,
    onlineCustomers,
    products,
    settings,
    createOnlineOrder,
    updateOnlineOrderStatus,
    deleteOnlineOrder,
    formatCurrency,
    formatDate,
    t,
    language,
  } = useApp();
  const isBn = language === 'bn';
  const statusLabel = (st: string) => !isBn ? st : ({ All: 'সব অর্ডার', Pending: 'অপেক্ষমাণ', Confirmed: 'নিশ্চিত', Processing: 'প্রক্রিয়াকরণ চলছে', Shipped: 'পাঠানো হয়েছে', Delivered: 'ডেলিভারি কমপ্লিট', Cancelled: 'বাতিল', Returned: 'ফেরত' } as Record<string,string>)[st] || st;
  const cityLabel = (c?: string) => !isBn ? c : c === 'Inside City' ? 'শহরের ভেতরে' : c === 'Outside City' ? 'শহরের বাইরে' : c;
  const courierLabel = (n?: string) => !n ? (isBn ? 'নিজস্ব' : 'In-House') : isBn && (n === 'In-House' || n === 'In-House Courier') ? 'নিজস্ব কুরিয়ার' : n;
  const payLabel = (m?: string) => !isBn ? m : ({ COD: 'COD', Card: 'কার্ড', 'Bank Transfer': 'ব্যাংক স্থানান্তর', Prepaid: 'আগাম পরিশোধ', Cash: 'নগদ' } as Record<string,string>)[m || ''] || m;
  const payStatusLabel = (m?: string) => !isBn ? m : ({ Paid: 'পরিশোধিত', Unpaid: 'অপরিশোধিত', 'Partially Paid': 'আংশিক পরিশোধিত', Pending: 'অপেক্ষমাণ', Cancelled: 'বাতিল', Refunded: 'ফেরত দেওয়া হয়েছে', Due: 'বাকি' } as Record<string,string>)[m || ''] || m;

  const availableProducts = useMemo(() => {
    const onl = onlineProducts || [];
    const pos = products || [];
    const map = new Map<string, any>();
    pos.forEach((p) => {
      map.set(p.id, {
        id: p.id,
        name: p.name,
        sellingPrice: Number(p.sellingPrice) || 0,
        buyingPrice: Number(p.buyingPrice) || 0,
        stock: p.currentStock !== undefined ? p.currentStock : (p.stock || 0),
        unit: p.unit || 'pcs',
        sku: p.sku || '',
        imageUrl: p.imageUrl,
      });
    });
    onl.forEach((p) => {
      const existing = map.get(p.id);
      map.set(p.id, {
        ...existing,
        id: p.id,
        name: p.name,
        sellingPrice: Number(p.sellingPrice) || (existing ? existing.sellingPrice : 0),
        buyingPrice: Number(p.buyingPrice) || (existing ? existing.buyingPrice : 0),
        stock: existing ? existing.stock : (p.stock !== undefined ? p.stock : 0),
        unit: p.unit || (existing ? existing.unit : 'pcs'),
        sku: p.sku || (existing ? existing.sku : ''),
        imageUrl: p.imageUrl || (existing ? existing.imageUrl : undefined),
      });
    });
    return Array.from(map.values());
  }, [onlineProducts, products]);

  const [activeStatusFilter, setActiveStatusFilter] = useState<OnlineOrderStatus | 'All'>(
    initialFilter
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedOrderForDetail, setSelectedOrderForDetail] = useState<OnlineOrder | null>(null);
  const [selectedOrderForInvoice, setSelectedOrderForInvoice] = useState<OnlineOrder | null>(null);
  const [statusUpdateModalOrder, setStatusUpdateModalOrder] = useState<OnlineOrder | null>(null);
  const [statusNoteOrReason, setStatusNoteOrReason] = useState('');
  const [targetStatusToSet, setTargetStatusToSet] = useState<OnlineOrderStatus>('Confirmed');
  const [incurredCourierCost, setIncurredCourierCost] = useState<number>(0);
  const [cancellationStage, setCancellationStage] = useState<string>('');

  // Customer Select & Search State
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);

  // Form State for creating a new online order
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryCity, setDeliveryCity] = useState<'Inside City' | 'Outside City'>('Inside City');
  const [deliveryPayer, setDeliveryPayer] = useState<DeliveryPayer>(
    settings.onlineBusiness?.delivery?.defaultPayer || 'Customer'
  );
  const [deliveryCharge, setDeliveryCharge] = useState<number>(
    settings.onlineBusiness?.delivery?.defaultInsideCityCharge || 80
  );
  const [courierCost, setCourierCost] = useState<number>(
    settings.onlineBusiness?.delivery?.defaultInsideCityCharge || 80
  );
  const [discount, setDiscount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'bKash' | 'Nagad' | 'Card' | 'Bank Transfer' | 'Prepaid'>('COD');
  const [courierName, setCourierName] = useState<string>('Steadfast');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Selected Order Items
  const [selectedItems, setSelectedItems] = useState<OnlineOrderItem[]>([]);
  const [itemSelectProductId, setItemSelectProductId] = useState('');
  const [itemSelectQty, setItemSelectQty] = useState(1);

  // Submission & Feedback States
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderFormError, setOrderFormError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Matching customers for search
  const filteredCustomerList = useMemo(() => {
    const list = onlineCustomers || [];
    if (!customerSearchQuery.trim()) return list.slice(0, 8);
    const q = customerSearchQuery.toLowerCase().trim();
    return list.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.id || '').toLowerCase().includes(q) ||
        (c.address && c.address.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q))
    ).slice(0, 10);
  }, [onlineCustomers, customerSearchQuery]);

  const handleSelectExistingCustomer = (cust: OnlineCustomer) => {
    setSelectedCustomerId(cust.id);
    setCustomerName(cust.name || '');
    setCustomerPhone(cust.phone || '');
    setCustomerEmail(cust.email || '');
    setDeliveryAddress(cust.address || '');
    if (cust.city === 'Outside City' || cust.city === 'Inside City') {
      handleCityChange(cust.city);
    }
    setIsCustomerDropdownOpen(false);
    setCustomerSearchQuery('');
  };

  const handleClearSelectedCustomer = () => {
    setSelectedCustomerId(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setDeliveryAddress('');
    setCustomerSearchQuery('');
  };

  // Update delivery charge and courier cost when city changes
  const handleCityChange = (city: 'Inside City' | 'Outside City') => {
    setDeliveryCity(city);
    const rate =
      city === 'Inside City'
        ? settings.onlineBusiness?.delivery?.defaultInsideCityCharge || 80
        : settings.onlineBusiness?.delivery?.defaultOutsideCityCharge || 150;
    setDeliveryCharge(rate);
    setCourierCost(rate);
  };

  // Add Item to Order Cart
  const handleAddItemToOrder = () => {
    if (!itemSelectProductId) return;
    const prod = availableProducts.find((p) => p.id === itemSelectProductId);
    if (!prod) return;

    const unitPrice = Number(prod.sellingPrice) || 0;
    const qty = Math.max(1, Number(itemSelectQty) || 1);

    const existingIdx = selectedItems.findIndex((i) => i.productId === prod.id);
    if (existingIdx >= 0) {
      const updated = [...selectedItems];
      const newQty = updated[existingIdx].quantity + qty;
      updated[existingIdx] = {
        ...updated[existingIdx],
        quantity: newQty,
        total: newQty * unitPrice,
      };
      setSelectedItems(updated);
    } else {
      const newItem: OnlineOrderItem = {
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        buyingPrice: Number(prod.buyingPrice) || 0,
        sellingPrice: unitPrice,
        quantity: qty,
        unit: prod.unit || 'pcs',
        total: qty * unitPrice,
        imageUrl: prod.imageUrl,
      };
      setSelectedItems([...selectedItems, newItem]);
    }
    setItemSelectProductId('');
    setItemSelectQty(1);
    setOrderFormError(null);
  };

  const handleUpdateItemQty = (prodId: string, newQty: number) => {
    const qty = Math.max(1, newQty);
    setSelectedItems((prev) =>
      prev.map((item) =>
        item.productId === prodId
          ? { ...item, quantity: qty, total: qty * (Number(item.sellingPrice) || 0) }
          : item
      )
    );
  };

  const handleRemoveItemFromOrder = (prodId: string) => {
    setSelectedItems(selectedItems.filter((i) => i.productId !== prodId));
  };

  const itemsSubtotal = useMemo(() => {
    return selectedItems.reduce(
      (sum, item) => sum + (Number(item.total) || (Number(item.sellingPrice) || 0) * (Number(item.quantity) || 1)),
      0
    );
  }, [selectedItems]);

  const calculatedGrandTotal = useMemo(() => {
    const sub = Number(itemsSubtotal) || 0;
    const ship = Number(deliveryCharge) || 0;
    const disc = Number(discount) || 0;
    if (deliveryPayer === 'Customer') {
      return Math.max(0, sub + ship - disc);
    }
    // Owner absorbs delivery expense
    return Math.max(0, sub - disc);
  }, [itemsSubtotal, discount, deliveryCharge, deliveryPayer]);

  const handleCreateOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderFormError(null);

    // Auto-include product if user selected one from dropdown but didn't click "+ Add Item"
    let currentItems = [...selectedItems];
    if (itemSelectProductId) {
      const prod = availableProducts.find((p) => p.id === itemSelectProductId);
      if (prod) {
        const unitPrice = Number(prod.sellingPrice) || 0;
        const qty = Math.max(1, Number(itemSelectQty) || 1);
        const existingIdx = currentItems.findIndex((i) => i.productId === prod.id);
        if (existingIdx >= 0) {
          const updated = [...currentItems];
          const newQty = updated[existingIdx].quantity + qty;
          updated[existingIdx] = {
            ...updated[existingIdx],
            quantity: newQty,
            total: newQty * unitPrice,
          };
          currentItems = updated;
        } else {
          currentItems = [
            ...currentItems,
            {
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku,
              buyingPrice: Number(prod.buyingPrice) || 0,
              sellingPrice: unitPrice,
              quantity: qty,
              unit: prod.unit || 'pcs',
              total: qty * unitPrice,
              imageUrl: prod.imageUrl,
            },
          ];
        }
        setSelectedItems(currentItems);
        setItemSelectProductId('');
        setItemSelectQty(1);
      }
    }

    // Required Field Validations
    if (!customerName.trim()) {
      setOrderFormError(isBn ? 'অনুগ্রহ করে কাস্টমারের নাম লিখুন।' : 'Please enter the customer name.');
      return;
    }
    if (!customerPhone.trim()) {
      setOrderFormError(isBn ? 'অনুগ্রহ করে কাস্টমারের ফোন নম্বর লিখুন।' : 'Please enter the customer phone number.');
      return;
    }
    if (!deliveryAddress.trim()) {
      setOrderFormError(isBn ? 'অনুগ্রহ করে ডেলিভারির ঠিকানা লিখুন।' : 'Please enter the delivery address.');
      return;
    }
    if (currentItems.length === 0) {
      setOrderFormError(isBn ? 'অনুগ্রহ করে অর্ডারে অন্তত একটি প্রোডাক্ট বেছে যোগ করুন।' : 'Please select and add at least one product to the order.');
      return;
    }

    try {
      setIsSubmittingOrder(true);
      setOrderFormError(null);

      const sub = currentItems.reduce(
        (sum, item) => sum + (Number(item.total) || (Number(item.sellingPrice) || 0) * (Number(item.quantity) || 1)),
        0
      );
      const ship = Number(deliveryCharge) || 0;
      const disc = Number(discount) || 0;
      const finalGrandTotal = deliveryPayer === 'Customer'
        ? Math.max(0, sub + ship - disc)
        : Math.max(0, sub - disc);

      const created = await createOnlineOrder({
        customerId: selectedCustomerId || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        deliveryAddress: deliveryAddress.trim(),
        deliveryCity,
        deliveryPayer,
        deliveryCharge: ship,
        courierCost: Number(courierCost) || ship,
        discount: disc,
        subtotal: sub,
        grandTotal: finalGrandTotal,
        paymentMethod,
        courierName,
        trackingNumber: trackingNumber.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        items: currentItems,
      });

      // Show success toast notification
      setSuccessToast(isBn ? `অর্ডার #${created.orderNo} সফলভাবে তৈরি হয়েছে!` : `Order #${created.orderNo} created successfully!`);
      setTimeout(() => setSuccessToast(null), 5000);

      // Reset Form and close modal only on success
      setIsCreateModalOpen(false);
      setSelectedItems([]);
      setSelectedCustomerId(null);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
      setDeliveryAddress('');
      setDiscount(0);
      setOrderNotes('');
      setTrackingNumber('');
      setOrderFormError(null);
    } catch (err: any) {
      console.error('[CreateOnlineOrder] Order submission failed:', err);
      setOrderFormError(isBn ? 'অর্ডার তৈরি করা যায়নি। নেটওয়ার্ক/ডেটাবেস সংযোগ যাচাই করে আবার চেষ্টা করুন।' : (err?.message || 'Failed to create order. Please check the network/database connection and try again.'));
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const list = onlineOrders || [];
    return list.filter((ord) => {
      // Status filter
      if (activeStatusFilter !== 'All') {
        if (ord.status !== activeStatusFilter) return false;
      }
      // Search term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchNo = ord.orderNo?.toLowerCase().includes(q);
        const matchCust = ord.customerName?.toLowerCase().includes(q);
        const matchPhone = ord.customerPhone?.toLowerCase().includes(q);
        const matchCourier = ord.courierName?.toLowerCase().includes(q);
        const matchTrack = ord.trackingNumber?.toLowerCase().includes(q);
        const matchCustId = ord.customerId?.toLowerCase().includes(q);
        if (!matchNo && !matchCust && !matchPhone && !matchCourier && !matchTrack && !matchCustId) {
          return false;
        }
      }
      return true;
    });
  }, [onlineOrders, activeStatusFilter, searchTerm]);

  // Order Counts by Status
  const counts = useMemo(() => {
    const list = onlineOrders || [];
    const map: Record<string, number> = {
      All: list.length,
      Pending: 0,
      Confirmed: 0,
      Processing: 0,
      Shipped: 0,
      Delivered: 0,
      Cancelled: 0,
      Returned: 0,
    };
    list.forEach((o) => {
      if (map[o.status] !== undefined) {
        map[o.status]++;
      }
    });
    return map;
  }, [onlineOrders]);

  const getStatusBadge = (status: OnlineOrderStatus) => {
    switch (status) {
      case 'Pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <Clock className="w-3 h-3" />
            <span>{isBn ? 'অপেক্ষমাণ' : 'Pending'}</span>
          </span>
        );
      case 'Confirmed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
            <CheckCircle2 className="w-3 h-3" />
            <span>{isBn ? 'নিশ্চিত' : 'Confirmed'}</span>
          </span>
        );
      case 'Processing':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-indigo-100 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800">
            <Package className="w-3 h-3" />
            <span>{isBn ? 'প্রক্রিয়াকরণ চলছে' : 'Processing'}</span>
          </span>
        );
      case 'Shipped':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-100 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-800">
            <Truck className="w-3 h-3" />
            <span>{isBn ? 'পাঠানো হয়েছে' : 'Shipped'}</span>
          </span>
        );
      case 'Delivered':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3" />
            <span>{isBn ? 'ডেলিভারি কমপ্লিট' : 'Delivered'}</span>
          </span>
        );
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
            <XCircle className="w-3 h-3" />
            <span>{isBn ? 'বাতিল' : 'Cancelled'}</span>
          </span>
        );
      case 'Returned':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
            <RotateCcw className="w-3 h-3" />
            <span>{isBn ? 'ফেরত' : 'Returned'}</span>
          </span>
        );
      default:
        return null;
    }
  };

  const handleOpenStatusModal = (order: OnlineOrder, nextStatus: OnlineOrderStatus) => {
    setStatusUpdateModalOrder(order);
    setTargetStatusToSet(nextStatus);
    setStatusNoteOrReason(order.cancellationReason || '');
    setCancellationStage(order.status);
    const defaultCost = order.courierCost !== undefined
      ? order.courierCost
      : (order.deliveryCharge || (order.deliveryCity === 'Outside City' ? 150 : 80));
    setIncurredCourierCost(defaultCost);
  };

  const handleConfirmStatusUpdate = async () => {
    if (!statusUpdateModalOrder) return;
    await updateOnlineOrderStatus(
      statusUpdateModalOrder.id,
      targetStatusToSet,
      {
        reason: statusNoteOrReason.trim() || undefined,
        cancellationStage: cancellationStage || statusUpdateModalOrder.status,
        courierCost: targetStatusToSet === 'Cancelled' || targetStatusToSet === 'Returned' ? incurredCourierCost : undefined,
      }
    );
    setStatusUpdateModalOrder(null);
    setStatusNoteOrReason('');
  };

  const selectedCustomerRecord = useMemo(() => {
    if (!selectedCustomerId) return null;
    return (onlineCustomers || []).find((c) => c.id === selectedCustomerId) || null;
  }, [onlineCustomers, selectedCustomerId]);

  return (
    <div className="space-y-6 relative">
      {/* Floating Success Notification Toast */}
      {successToast && (
        <div className="fixed top-5 right-5 z-50 animate-in fade-in slide-in-from-top-3 flex items-center gap-3 px-4 py-3 bg-emerald-600 text-white rounded-2xl shadow-xl shadow-emerald-600/30 font-semibold text-xs border border-emerald-500">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successToast}</span>
          <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            type="button"
            onClick={() => setSuccessToast(null)}
            className="p-1 rounded-lg hover:bg-emerald-700 ml-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>{isBn ? 'অনলাইন অর্ডার' : 'Online Orders'}</span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'আসা অনলাইন অর্ডার, কাস্টমার লিস্টের সংযোগ, ডেলিভারি চার্জ ও কুরিয়ার ট্র্যাকিং ম্যানেজ করুন।' : 'Manage incoming online orders, customer directory linkage, delivery charges, and courier tracking.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              handleClearSelectedCustomer();
              setOrderFormError(null);
              setIsCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.01]"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? '+ অনলাইন অর্ডার তৈরি করুন' : '+ Create Online Order'}</span>
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
        {[
          { id: 'All', label: isBn ? 'সব অর্ডার' : 'All Orders', count: counts.All },
          { id: 'Pending', label: isBn ? 'অপেক্ষমাণ' : 'Pending', count: counts.Pending, color: 'text-amber-600' },
          { id: 'Confirmed', label: isBn ? 'নিশ্চিত' : 'Confirmed', count: counts.Confirmed, color: 'text-blue-600' },
          { id: 'Processing', label: isBn ? 'প্রক্রিয়াকরণ চলছে' : 'Processing', count: counts.Processing, color: 'text-indigo-600' },
          { id: 'Shipped', label: isBn ? 'পাঠানো হয়েছে' : 'Shipped', count: counts.Shipped, color: 'text-purple-600' },
          { id: 'Delivered', label: isBn ? 'ডেলিভারি কমপ্লিট' : 'Delivered', count: counts.Delivered, color: 'text-emerald-600' },
          { id: 'Cancelled', label: isBn ? 'বাতিল' : 'Cancelled', count: counts.Cancelled, color: 'text-rose-600' },
          { id: 'Returned', label: isBn ? 'ফেরত' : 'Returned', count: counts.Returned, color: 'text-slate-600' },
        ].map((tab) => {
          const isActive = activeStatusFilter === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveStatusFilter(tab.id as any)}
              className={`whitespace-nowrap inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/60 border border-slate-200 dark:border-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder={isBn ? 'অর্ডার নম্বর, কাস্টমারের নাম, ফোন, কুরিয়ার বা ট্র্যাকিং নম্বর দিয়ে খুঁজুন...' : 'Search by order #, customer name, phone, courier or tracking #...'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500"
          />
          {searchTerm && (
            <button aria-label={isBn ? 'খোঁজা ডিলিট করুন' : 'Clear search'}
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Orders Table Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{isBn ? 'কোনো অনলাইন অর্ডার পাওয়া যায়নি' : 'No online orders found'}</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              {isBn ? 'একটি অনলাইন অর্ডার তৈরি করুন অথবা অবস্থা ও খোঁজার ছাঁকনি বদলান।' : 'Create an online order or adjust your status and search filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3.5">{isBn ? 'অর্ডারের তথ্য' : 'Order Info'}</th>
                  <th className="px-4 py-3.5">{isBn ? 'Customers' : 'Customer'}</th>
                  <th className="px-4 py-3.5">{isBn ? 'Products' : 'Items'}</th>
                  <th className="px-4 py-3.5">{isBn ? 'ডেলিভারি চার্জ' : 'Delivery Fee'}</th>
                  <th className="px-4 py-3.5">{isBn ? 'সর্বমোট' : 'Grand Total'}</th>
                  <th className="px-4 py-3.5">{isBn ? 'অবস্থা' : 'Status'}</th>
                  <th className="px-4 py-3.5 text-right">{isBn ? 'কাজ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {filteredOrders.map((order) => {
                  const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
                  const isCancelled = order.status === 'Cancelled';
                  const isReturned = order.status === 'Returned';
                  const isDelivered = order.status === 'Delivered';
                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Order Info */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col">
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            #{order.orderNo}
                          </span>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            {formatDate(order.createdAt)}
                          </span>
                          {order.courierName && (
                            <span className="text-[11px] text-slate-500 font-semibold mt-0.5">
                              🚚 {courierLabel(order.courierName)}
                              {order.trackingNumber ? ` (${order.trackingNumber})` : ''}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Customer */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col max-w-[200px]">
                          <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1">
                            <User className="w-3 h-3 text-slate-400" />
                            {order.customerName}
                          </span>
                          <span className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {order.customerPhone}
                          </span>
                          <span className="text-[11px] text-slate-400 truncate mt-0.5">
                            📍 {order.deliveryAddress || cityLabel(order.deliveryCity) || (isBn ? 'সাধারণ ডেলিভারি' : 'Standard Delivery')}
                          </span>
                        </div>
                      </td>

                      {/* Items */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col">
                          <span className="font-semibold">
                            {isBn ? `${itemCount}টি প্রোডাক্ট` : `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
                          </span>
                          <span className="text-[11px] text-slate-400 truncate max-w-[160px]">
                            {order.items.map((i) => `${i.productName} (${isBn ? '×' : 'x'}${i.quantity})`).join(', ')}
                          </span>
                        </div>
                      </td>

                      {/* Delivery Charge & Payer */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatCurrency(order.deliveryCharge)}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-1.5 py-0.5 rounded w-fit mt-0.5 ${
                              order.deliveryPayer === 'Owner'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            }`}
                          >
                            {order.deliveryPayer === 'Owner' ? (isBn ? 'ফ্রি (মালিক দিয়েছেন)' : 'Free (Owner Pays)') : (isBn ? 'কাস্টমার দিয়েছেন' : 'Paid by Customer')}
                          </span>
                        </div>
                      </td>

                      {/* Grand Total */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900 dark:text-white text-sm">
                            {formatCurrency(order.grandTotal)}
                          </span>
                          <span className="text-[11px] text-slate-400 font-semibold uppercase">
                            {payLabel(order.paymentMethod)} • {payStatusLabel(order.paymentStatus)}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <div className="space-y-1">
                          {getStatusBadge(order.status)}
                          {isCancelled && order.financialImpact !== undefined && order.financialImpact < 0 && (
                            <span className="block text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              {isBn ? 'কুরিয়ার ক্ষতি:' : 'Courier Loss:'} {formatCurrency(order.financialImpact)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Quick Actions */}
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* 1-Click Status Stepper Action */}
                          {order.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Confirmed')}
                                className="px-2.5 py-1 text-xs font-semibold text-blue-600 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'অ্যাপ্রুভাল করুন' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Cancelled')}
                                title={isBn ? 'অর্ডার বাতিল করুন' : 'Cancel Order'}
                                className="px-2 py-1 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'বাতিল' : 'Cancel'}
                              </button>
                            </>
                          )}
                          {order.status === 'Confirmed' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Processing')}
                                className="px-2.5 py-1 text-xs font-semibold text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'প্যাক / প্রক্রিয়া করুন' : 'Pack / Process'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Cancelled')}
                                title={isBn ? 'অর্ডার বাতিল করুন' : 'Cancel Order'}
                                className="px-2 py-1 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'বাতিল' : 'Cancel'}
                              </button>
                            </>
                          )}
                          {order.status === 'Processing' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Shipped')}
                                className="px-2.5 py-1 text-xs font-semibold text-purple-600 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'কুরিয়ারের হাতে দিন' : 'Hand to Courier'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Cancelled')}
                                title={isBn ? 'অর্ডার বাতিল করুন' : 'Cancel Order'}
                                className="px-2 py-1 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'বাতিল' : 'Cancel'}
                              </button>
                            </>
                          )}
                          {order.status === 'Shipped' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Delivered')}
                                title={isBn ? 'ডেলিভারি সফল' : 'Delivery Successful'}
                                className="px-2 py-1 text-xs font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'ডেলিভারি কমপ্লিট' : 'Delivered'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Cancelled')}
                                title={isBn ? 'অর্ডার বাতিল করুন' : 'Cancel Order'}
                                className="px-2 py-1 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'বাতিল' : 'Cancel'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(order, 'Returned')}
                                title={isBn ? 'অর্ডার ফেরত নিন' : 'Return Order'}
                                className="px-2 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 rounded-lg transition-colors"
                              >
                                {isBn ? 'ফেরত' : 'Return'}
                              </button>
                            </>
                          )}
                          {order.status === 'Delivered' && (
                            <button
                              type="button"
                              onClick={() => handleOpenStatusModal(order, 'Returned')}
                              title={isBn ? 'ফেরত / টাকা ফেরত হিসেবে চিহ্নিত করুন' : 'Mark as Returned / Refunded'}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg transition-colors"
                            >
                              {isBn ? 'ফেরত' : 'Return'}
                            </button>
                          )}

                          {/* Invoice Print Button */}
                          <button aria-label={isBn ? 'অনলাইন ইনভয়েস ছাপুন' : 'Print Online Invoice'}
                            type="button"
                            onClick={() => setSelectedOrderForInvoice(order)}
                            title={isBn ? 'অনলাইন ইনভয়েস ছাপুন' : 'Print Online Invoice'}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {/* Detail Button */}
                          <button aria-label={isBn ? 'অর্ডারের ডিটেইলস দেখুন' : 'View Order Details'}
                            type="button"
                            onClick={() => setSelectedOrderForDetail(order)}
                            title={isBn ? 'অর্ডারের ডিটেইলস দেখুন' : 'View Order Details'}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CREATE ONLINE ORDER MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5">
            <div className="shrink-0 flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {isBn ? 'নতুন অনলাইন অর্ডার তৈরি করুন' : 'Create New Online Order'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isBn ? 'লিস্ট থেকে কাস্টমার বেছে নিন বা নতুন যোগ করুন, ডেলিভারি চার্জ ও প্রোডাক্ট সাজান।' : 'Select customer from directory or add new, configure delivery charge and items.'}
                  </p>
                </div>
              </div>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => {
                  setIsCreateModalOpen(false);
                  setOrderFormError(null);
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message Alert Banner */}
            {orderFormError && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 flex items-start gap-3 animate-in fade-in">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1 text-xs">
                  <span className="font-bold block">{isBn ? 'অর্ডার তৈরি করা যায়নি:' : 'Could not create order:'}</span>
                  <span>{orderFormError}</span>
                </div>
                <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  type="button"
                  onClick={() => setOrderFormError(null)}
                  className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <form onSubmit={handleCreateOrderSubmit} className="flex flex-col min-h-0 flex-1 space-y-4 text-xs">
              <div className="overflow-y-auto min-h-0 space-y-4 pr-1">
              {/* CUSTOMER SELECTION SECTION */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                    <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>{isBn ? 'কাস্টমার সিলেক্ট (অনলাইন লিস্ট)' : 'Customer Selection (Online Directory)'}</span>
                  </div>
                  {selectedCustomerId ? (
                    <button
                      type="button"
                      onClick={handleClearSelectedCustomer}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
                    >
                      {isBn ? 'কাস্টমার বদলান' : 'Change Customer'}
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {isBn ? 'আগের কাস্টমার খুঁজুন অথবা নিচে ডিটেইলস লিখুন' : 'Search existing or type details below'}
                    </span>
                  )}
                </div>

                {!selectedCustomerId ? (
                  <div className="space-y-2 relative">
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder={isBn ? 'নাম, ফোন নম্বর, কাস্টমারের আইডি বা ঠিকানা দিয়ে কাস্টমার খুঁজুন...' : 'Search customer by name, phone number, customer ID or address...'}
                        value={customerSearchQuery}
                        onFocus={() => setIsCustomerDropdownOpen(true)}
                        onChange={(e) => {
                          setCustomerSearchQuery(e.target.value);
                          setIsCustomerDropdownOpen(true);
                        }}
                        className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500"
                      />
                      {customerSearchQuery && (
                        <button aria-label={isBn ? 'কাস্টমার খোঁজা ডিলিট করুন' : 'Clear customer search'}
                          type="button"
                          onClick={() => setCustomerSearchQuery('')}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Customer Dropdown Results */}
                    {isCustomerDropdownOpen && (
                      <div className="absolute z-20 top-full left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredCustomerList.length === 0 ? (
                          <div className="p-3 text-center text-slate-400">
                            {isBn ? 'মিলে যাওয়া কোনো কাস্টমার পাওয়া যায়নি। নতুন তৈরি করতে নিচে নিজে ডিটেইলস লিখুন।' : 'No matching customer found. Enter details manually below to create new.'}
                          </div>
                        ) : (
                          filteredCustomerList.map((cust) => (
                            <button
                              key={cust.id}
                              type="button"
                              onClick={() => handleSelectExistingCustomer(cust)}
                              className="w-full text-left p-2.5 hover:bg-indigo-50/70 dark:hover:bg-slate-800 flex items-center justify-between transition-colors"
                            >
                              <div>
                                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                  <span>{cust.name}</span>
                                  <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.2 rounded">
                                    {cust.phone}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-sm">
                                  📍 {cust.address || (isBn ? 'কোনো ঠিকানা সংরক্ষিত নেই' : 'No address saved')} {cust.city ? `(${cityLabel(cust.city)})` : ''}
                                </div>
                              </div>
                              <div className="text-right text-[11px]">
                                <span className="font-bold text-slate-700 dark:text-slate-300 block">
                                  {isBn ? `${cust.totalOrders || 0}টি অর্ডার` : `${cust.totalOrders || 0} orders`}
                                </span>
                                <span className="text-slate-400">
                                  {formatCurrency(cust.totalSpent || 0)}
                                </span>
                              </div>
                            </button>
                          ))
                        )}
                        <div className="p-2 bg-slate-50 dark:bg-slate-800/80 text-center">
                          <button
                            type="button"
                            onClick={() => setIsCustomerDropdownOpen(false)}
                            className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                          >
                            {isBn ? 'খোঁজার লিস্ট বন্ধ করুন' : 'Close Search Dropdown'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Selected Customer Card Preview */
                  <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold">
                        <Check className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>{customerName}</span>
                          <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                            📞 {customerPhone}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          {deliveryAddress || (isBn ? 'ঠিকানা নেওয়া হয়েছে' : 'Address loaded')} • {cityLabel(deliveryCity)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearSelectedCustomer}
                      className="px-2.5 py-1 text-xs font-semibold text-rose-600 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-50"
                    >
                      {isBn ? 'কাস্টমার ডিলিট করুন' : 'Clear Customer'}
                    </button>
                  </div>
                )}

                {/* Customer Input Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isBn ? 'কাস্টমারের নাম *' : 'Customer Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isBn ? 'যেমন তানভীর আহমেদ' : 'e.g. Tanvir Ahmed'}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isBn ? 'ফোন নম্বর *' : 'Phone Number *'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isBn ? 'যেমন 01XXXXXXXXX' : 'e.g. 01XXXXXXXXX'}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}
                    </label>
                    <input
                      type="email"
                      placeholder="customer@email.com"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Delivery Address & City */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isBn ? 'ডেলিভারির পুরো ঠিকানা *' : 'Delivery Full Address *'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isBn ? 'বাসা/সড়ক/এলাকা, থানা, জেলা' : 'House/Road/Area, Police Station, District'}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isBn ? 'ডেলিভারির এলাকা' : 'Delivery Region'}
                    </label>
                    <select
                      value={deliveryCity}
                      onChange={(e) => handleCityChange(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="Inside City">{isBn ? 'শহরের ভেতরে (নির্ধারিত ৳80)' : 'Inside City (৳80 default)'}</option>
                      <option value="Outside City">{isBn ? 'শহরের বাইরে (নির্ধারিত ৳150)' : 'Outside City (৳150 default)'}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Product Selector Section */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {t('addProductToOrder') || 'Add Products To Order'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {isBn ? `${availableProducts.length}টি প্রোডাক্ট পাওয়া যাচ্ছে` : `${availableProducts.length} products available`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={itemSelectProductId}
                    onChange={(e) => setItemSelectProductId(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">{t('selectOnlineProduct') || '-- Choose Product --'}</option>
                    {availableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatCurrency(p.sellingPrice)} ({t('stock') || 'Stock'}: {p.stock || 0})
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    min="1"
                    value={itemSelectQty}
                    onChange={(e) => setItemSelectQty(Math.max(1, Number(e.target.value)))}
                    className="w-16 px-2 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-center"
                  />

                  <button
                    type="button"
                    onClick={handleAddItemToOrder}
                    disabled={!itemSelectProductId}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl transition-colors"
                  >
                    {isBn ? '+ প্রোডাক্ট যোগ করুন' : '+ Add Item'}
                  </button>
                </div>

                {/* Selected Items List */}
                {selectedItems.length > 0 ? (
                  <div className="border-t border-slate-200 dark:border-slate-700 pt-2.5 space-y-2">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {isBn ? 'অর্ডারের প্রোডাক্ট' : 'Order Items'} ({selectedItems.length})
                    </div>
                    {selectedItems.map((item) => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-xs shadow-sm"
                      >
                        <div className="flex-1 min-w-0 pr-2">
                          <span className="font-semibold text-slate-900 dark:text-white block truncate">
                            {item.productName}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isBn ? 'ইউনিট দাম:' : 'Unit Price:'} <strong>{formatCurrency(item.sellingPrice)}</strong>
                          </span>
                        </div>

                        {/* Quantity Stepper */}
                        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                          <button aria-label={isBn ? 'অ্যামাউন্ট কমান' : 'Decrease quantity'}
                            type="button"
                            onClick={() => handleUpdateItemQty(item.productId, item.quantity - 1)}
                            disabled={item.quantity <= 1}
                            className="w-6 h-6 flex items-center justify-center rounded bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-30 font-bold hover:bg-slate-200 transition-colors"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => handleUpdateItemQty(item.productId, Number(e.target.value) || 1)}
                            className="w-10 text-center text-xs font-bold bg-transparent border-0 text-slate-900 dark:text-white p-0 focus:ring-0"
                          />
                          <button aria-label={isBn ? 'অ্যামাউন্ট বাড়ান' : 'Increase quantity'}
                            type="button"
                            onClick={() => handleUpdateItemQty(item.productId, item.quantity + 1)}
                            className="w-6 h-6 flex items-center justify-center rounded bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-200 transition-colors"
                          >
                            +
                          </button>
                        </div>

                        <div className="flex items-center gap-3 pl-3">
                          <span className="font-bold text-sm text-indigo-600 dark:text-indigo-400 min-w-[60px] text-right">
                            {formatCurrency(item.total)}
                          </span>
                          <button aria-label={isBn ? 'প্রোডাক্ট সরান' : 'Remove Item'}
                            type="button"
                            onClick={() => handleRemoveItemFromOrder(item.productId)}
                            title={isBn ? 'প্রোডাক্ট সরান' : 'Remove Item'}
                            className="p-1 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* Quick Subtotal Indicator */}
                    <div className="flex justify-between items-center px-1 pt-1 text-xs">
                      <span className="font-medium text-slate-500">{isBn ? 'প্রোডাক্টের উপমোট:' : 'Products Subtotal:'}</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {formatCurrency(itemsSubtotal)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                    {isBn ? 'এখনো কোনো প্রোডাক্ট যোগ করা হয়নি। এই অর্ডারে যোগ করতে ওপরে একটি প্রোডাক্ট বেছে নিন।' : 'No products added yet. Select a product above to add to this order.'}
                  </div>
                )}
              </div>

              {/* Delivery Charge & Payer Selection */}
              <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white text-xs">
                    {isBn ? 'ডেলিভারি চার্জ কে দেবেন?' : 'Delivery Charge & Who Pays'}
                  </span>
                  <div className="flex items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="deliveryPayer"
                        checked={deliveryPayer === 'Customer'}
                        onChange={() => setDeliveryPayer('Customer')}
                        className="text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-medium text-slate-800 dark:text-slate-200">{isBn ? 'কাস্টমার দেবেন' : 'Customer Pays'}</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="deliveryPayer"
                        checked={deliveryPayer === 'Owner'}
                        onChange={() => setDeliveryPayer('Owner')}
                        className="text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        {isBn ? 'মালিক দেবেন (ফ্রি ডেলিভারি)' : 'Owner Pays (Free Delivery)'}
                      </span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'কাস্টমারের কাছ থেকে ডেলিভারি চার্জ' : 'Delivery Charge from Customer'} ({settings.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={deliveryCharge}
                      onChange={(e) => setDeliveryCharge(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'কুরিয়ারকে দিতে হবে' : 'Courier Cost'} ({settings.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={courierCost}
                      onChange={(e) => setCourierCost(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'ছাড়' : 'Discount'} ({settings.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={discount}
                      onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'পেমেন্টের মাধ্যম' : 'Payment Method'}
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="COD">{isBn ? 'ক্যাশ অন ডেলিভারি (COD)' : 'Cash On Delivery (COD)'}</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Card">{isBn ? 'ক্রেডিট/ডেবিট কার্ড' : 'Credit/Debit Card'}</option>
                      <option value="Bank Transfer">{isBn ? 'ব্যাংক স্থানান্তর' : 'Bank Transfer'}</option>
                      <option value="Prepaid">{isBn ? 'আগাম পরিশোধ' : 'Prepaid'}</option>
                    </select>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">{isBn ? 'একটা কাস্টমারের কাছ থেকে নেওয়া হয়, আরেকটা কুরিয়ার কোম্পানিকে দেওয়া হয় — দুটো আলাদা হিসাব।' : 'One is charged to the customer, the other is paid to the courier company.'}</p>

                {/* Clear Live Calculation Breakdown Card */}
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/80 space-y-2">
                  <div className="flex justify-between items-center text-xs text-slate-600 dark:text-slate-300">
                    <span>{isBn ? 'প্রোডাক্টের উপমোট:' : 'Products Subtotal:'}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{formatCurrency(itemsSubtotal)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {isBn ? 'কাস্টমারের কাছ থেকে ডেলিভারি চার্জ' : 'Delivery Charge from Customer'} ({deliveryPayer === 'Customer' ? (isBn ? 'Customers' : 'Customer') : (isBn ? 'দোকানের ফ্রি ডেলিভারি' : 'Store Free Delivery')}):
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {deliveryPayer === 'Customer' ? `+ ${formatCurrency(deliveryCharge)}` : `(${isBn ? 'দোকান দিয়েছে' : 'Store Paid'}: ${formatCurrency(deliveryCharge)})`}
                    </span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between items-center text-xs text-emerald-600 dark:text-emerald-400">
                      <span>{isBn ? 'ছাড়:' : 'Discount:'}</span>
                      <span className="font-semibold">-{formatCurrency(discount)}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                        {isBn ? 'সর্বমোট' : 'Grand Total'}
                      </span>
                      <span className="block text-[11px] text-slate-400">
                        {deliveryPayer === 'Customer' ? (isBn ? 'উপমোট + ডেলিভারি − ছাড়' : 'Subtotal + Delivery - Discount') : (isBn ? 'উপমোট − ছাড়' : 'Subtotal - Discount')}
                      </span>
                    </div>
                    <span className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(calculatedGrandTotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Courier & Tracking Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'কুরিয়ার অংশীদার' : 'Courier Partner'}
                  </label>
                  <select
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {(
                      settings.onlineBusiness?.delivery?.supportedCouriers || [
                        'Steadfast',
                        'Pathao',
                        'RedX',
                        'Paperfly',
                        'In-House Courier',
                      ]
                    ).map((c) => (
                      <option key={c} value={c}>
                        {courierLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'কুরিয়ার ট্র্যাকিং নম্বর (ঐচ্ছিক)' : 'Courier Tracking # (Optional)'}
                  </label>
                  <input
                    type="text"
                    placeholder={isBn ? 'যেমন STF-849202' : 'e.g. STF-849202'}
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'কাস্টমার / ডেলিভারির নোট' : 'Customer / Delivery Notes'}
                </label>
                <input
                  type="text"
                  placeholder={isBn ? 'যেমন বিকেল ৪টার পর ডেলিভারি দিন, ডেলিভারির আগে ফোন করুন' : 'e.g. Deliver after 4 PM, call before delivery'}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              </div>
              {/* Submit Buttons */}
              <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedItems.length > 0 ? (
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      {isBn ? `অর্ডারে ${selectedItems.length}টি প্রোডাক্ট যোগ হয়েছে` : `${selectedItems.length} ${selectedItems.length === 1 ? 'item' : 'items'} added to order`}
                    </span>
                  ) : itemSelectProductId ? (
                    <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                      {isBn ? 'অর্ডার তৈরি করুন-এ ক্লিক করলেই বেছে নেওয়া প্রোডাক্টটি নিজে থেকে যোগ হবে' : 'Selected product will be automatically added when you click Create Order'}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {isBn ? 'ওপরে অন্তত ১টি প্রোডাক্ট বেছে যোগ করুন' : 'Select and add at least 1 product above'}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isSubmittingOrder}
                    onClick={() => {
                      setIsCreateModalOpen(false);
                      setOrderFormError(null);
                    }}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingOrder}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl shadow-md shadow-indigo-600/20 transition-all cursor-pointer hover:scale-[1.01]"
                  >
                    {isSubmittingOrder ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{isBn ? 'অর্ডার তৈরি হচ্ছে...' : 'Creating Order...'}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isBn ? 'অর্ডার তৈরি করুন' : 'Create Order'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STATUS ADVANCE / CANCELLATION MODAL */}
      {statusUpdateModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isBn ? 'অর্ডারের অবস্থা আপডেট করুন:' : 'Update Order Status:'} #{statusUpdateModalOrder.orderNo}
              </h3>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setStatusUpdateModalOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-3">
              <p className="text-slate-600 dark:text-slate-400">
                {isBn ? 'কাস্টমার:' : 'Customer:'} <strong>{statusUpdateModalOrder.customerName}</strong> ({statusUpdateModalOrder.customerPhone})
              </p>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'কাঙ্ক্ষিত অবস্থা বেছে নিন:' : 'Select Target Status:'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Returned'] as OnlineOrderStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTargetStatusToSet(st)}
                        className={`p-2 rounded-xl text-xs font-semibold border text-center transition-all ${
                          targetStatusToSet === st
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 font-bold'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                        }`}
                      >
                        {statusLabel(st)}
                      </button>
                    )
                  )}
                </div>
              </div>

              {(targetStatusToSet === 'Cancelled' || targetStatusToSet === 'Returned') && (
                <div className="space-y-2.5 p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
                  <div>
                    <label className="block font-semibold text-rose-900 dark:text-rose-200 mb-1">
                      {isBn ? `${statusLabel(targetStatusToSet)}-এর কারণ *` : `Reason for ${targetStatusToSet} *`}
                    </label>
                    <input
                      type="text"
                      placeholder={isBn ? 'যেমন কাস্টমার ডেলিভারি নিতে অস্বীকার করেছেন, ভুল ফোন নম্বর, অর্ডার বাতিল...' : 'e.g. Customer refused delivery, wrong phone number, order cancelled...'}
                      value={statusNoteOrReason}
                      onChange={(e) => setStatusNoteOrReason(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>

                  {/* Quick Reason Suggestions */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(isBn ? [
                      'কাস্টমার অর্ডার বাতিল করেছেন',
                      'দরজায় কাস্টমার নিতে অস্বীকার করেছেন',
                      'কাস্টমারের ফোনে যোগাযোগ করা যাচ্ছে না',
                      'ভুল ডেলিভারি ঠিকানা',
                      'পথে ক্ষতিগ্রস্ত হয়েছে',
                    ] : [
                      'Customer cancelled order',
                      'Customer refused at doorstep',
                      'Customer phone unreachable',
                      'Wrong delivery address',
                      'Damaged in transit',
                    ]).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setStatusNoteOrReason(tag)}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>

                  {/* Courier Cost Incurred on Cancellation */}
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {isBn ? 'বাতিল/ফেরতে কুরিয়ারকে দিতে হবে (কুরিয়ার ক্ষতি)' : 'Courier Cost (Incurred Courier Loss)'} ({settings.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={incurredCourierCost}
                      onChange={(e) => setIncurredCourierCost(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {isBn ? 'পার্সেল কুরিয়ারের হাতে দেওয়া বা প্যাক করা হয়ে থাকলে কুরিয়ার খরচ ডেলিভারি ক্ষতি হিসেবে রেকর্ড হবে।' : 'If the parcel was handed to courier or packaged, courier fee is recorded as a delivery loss.'}
                    </p>
                  </div>

                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    {isBn ? '✓ অর্ডার করা প্রোডাক্ট নিজে থেকে আপনার দোকানের স্টকে ফিরে যাবে।' : '✓ Ordered items will be automatically restocked into your store inventory.'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStatusUpdateModalOrder(null)}
                className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 rounded-xl"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusUpdate}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow"
              >
                {isBn ? 'আপডেট কনফার্ম করুন' : 'Confirm Update'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE ONLINE ORDER INVOICE MODAL */}
      {selectedOrderForInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-xl max-h-[92dvh] overflow-y-auto bg-white text-slate-900 rounded-2xl shadow-2xl p-6 space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">{isBn ? 'অনলাইন ইনভয়েস ও ডেলিভারি স্লিপ' : 'Online Invoice & Delivery Slip'}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 rounded-xl shadow hover:bg-indigo-700 transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isBn ? 'ইনভয়েস ছাপুন' : 'Print Invoice'}</span>
                </button>
                <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  type="button"
                  onClick={() => setSelectedOrderForInvoice(null)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Receipt Layout */}
            <div className="space-y-4 text-xs font-mono">
              <div className="text-center pb-3 border-b border-dashed border-slate-300">
                <h2 className="text-base font-bold tracking-wide">
                  {settings.brandName || (isBn ? 'YearInvo দোকান' : 'YearInvo Store')}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {settings.receiptHeader || (isBn ? 'অনলাইন অর্ডারের রসিদ' : 'Online Order Receipt')}
                </p>
                <div className="mt-2 inline-block px-3 py-1 rounded bg-slate-100 font-bold text-xs">
                  {isBn ? 'অর্ডার:' : 'ORDER:'} #{selectedOrderForInvoice.orderNo}
                </div>
              </div>

              {/* Customer Delivery Info */}
              <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'কাস্টমার:' : 'Customer:'}</span>
                  <span className="font-bold">{selectedOrderForInvoice.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'ফোন:' : 'Phone:'}</span>
                  <span className="font-bold">{selectedOrderForInvoice.customerPhone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'ঠিকানা:' : 'Address:'}</span>
                  <span className="font-medium text-right max-w-[240px]">
                    {selectedOrderForInvoice.deliveryAddress}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'কুরিয়ার:' : 'Courier:'}</span>
                  <span className="font-bold">
                    {courierLabel(selectedOrderForInvoice.courierName)}
                    {selectedOrderForInvoice.trackingNumber
                      ? ` (${selectedOrderForInvoice.trackingNumber})`
                      : ''}
                  </span>
                </div>
              </div>

              {/* Items Table */}
              <table className="w-full text-left">
                <thead className="border-b border-slate-300 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="py-1.5">{isBn ? 'Products' : 'Item'}</th>
                    <th className="py-1.5 text-center">{isBn ? 'অ্যামাউন্ট' : 'Qty'}</th>
                    <th className="py-1.5 text-right">{isBn ? 'দাম' : 'Price'}</th>
                    <th className="py-1.5 text-right">{isBn ? 'মোট' : 'Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedOrderForInvoice.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5">{item.productName}</td>
                      <td className="py-1.5 text-center">{item.quantity}</td>
                      <td className="py-1.5 text-right">{formatCurrency(item.sellingPrice)}</td>
                      <td className="py-1.5 text-right font-semibold">
                        {formatCurrency(item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Financial Calculation */}
              <div className="pt-2 border-t border-slate-300 space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>{isBn ? 'উপমোট:' : 'Subtotal:'}</span>
                  <span>{formatCurrency(selectedOrderForInvoice.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    {isBn ? 'কাস্টমারের কাছ থেকে ডেলিভারি চার্জ' : 'Delivery Charge from Customer'} ({selectedOrderForInvoice.deliveryPayer === 'Owner' ? (isBn ? 'দোকান দিয়েছে' : 'Paid by Store') : (isBn ? 'Customers' : 'Customer')}):
                  </span>
                  <span>{formatCurrency(selectedOrderForInvoice.deliveryCharge)}</span>
                </div>
                {selectedOrderForInvoice.discount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>{isBn ? 'ছাড়:' : 'Discount:'}</span>
                    <span>-{formatCurrency(selectedOrderForInvoice.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm border-t border-slate-400 pt-1 text-slate-900">
                  <span>{isBn ? 'দিতে / আদায় করতে হবে:' : 'Amount to Pay / Collect:'}</span>
                  <span>{formatCurrency(selectedOrderForInvoice.grandTotal)}</span>
                </div>
              </div>

              <div className="text-center pt-3 text-[11px] text-slate-500 border-t border-dashed border-slate-300">
                <p>{isBn ? 'পেমেন্ট:' : 'Payment:'} {payLabel(selectedOrderForInvoice.paymentMethod)} ({payStatusLabel(selectedOrderForInvoice.paymentStatus)})</p>
                <p className="mt-1">
                  {/* Strip the old default fake support number if still stored. */}
                  {(settings.receiptFooter || '')
                    .replace(/\s*For support:\s*\+?880[\s-]?1700[\s-]?000000\.?/i, '')
                    .replace(/\+?880[\s-]?1700[\s-]?000000/g, '')
                    .trim() || (isBn ? 'আমাদের কাছ থেকে অনলাইনে কেনাকাটার জন্য ধন্যবাদ!' : 'Thank you for shopping online with us!')}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      {selectedOrderForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isBn ? 'অর্ডারের ডিটেইলস' : 'Order Details'} #{selectedOrderForDetail.orderNo}
                </h3>
                <span className="text-xs text-slate-400">
                  {isBn ? 'অর্ডারের তারিখ' : 'Placed on'} {formatDate(selectedOrderForDetail.createdAt)}
                </span>
              </div>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setSelectedOrderForDetail(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <span className="font-semibold text-slate-600 dark:text-slate-400">{isBn ? 'বর্তমান অবস্থা' : 'Current Status'}</span>
                <div>{getStatusBadge(selectedOrderForDetail.status)}</div>
              </div>

              {selectedOrderForDetail.status === 'Cancelled' && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 space-y-1">
                  <div className="font-bold text-rose-800 dark:text-rose-200">
                    {isBn ? 'বাতিল:' : 'Cancelled:'} {selectedOrderForDetail.cancellationReason || (isBn ? 'কোনো কারণ বলা হয়নি' : 'No reason specified')}
                  </div>
                  {selectedOrderForDetail.cancelledBy && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      {isBn ? 'বাতিল করেছেন:' : 'Cancelled By:'} {selectedOrderForDetail.cancelledBy} • {isBn ? 'ধাপ:' : 'Stage:'} {selectedOrderForDetail.cancellationStage ? statusLabel(selectedOrderForDetail.cancellationStage) : '—'}
                    </div>
                  )}
                  {selectedOrderForDetail.financialImpact !== undefined && selectedOrderForDetail.financialImpact < 0 && (
                    <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      {isBn ? 'কুরিয়ার ডেলিভারি ক্ষতি:' : 'Courier Delivery Loss:'} {formatCurrency(selectedOrderForDetail.financialImpact)}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'কাস্টমার:' : 'Customer:'}</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {selectedOrderForDetail.customerName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'ফোন:' : 'Phone:'}</span>
                  <span className="font-semibold">{selectedOrderForDetail.customerPhone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'ডেলিভারির ঠিকানা:' : 'Delivery Address:'}</span>
                  <span className="font-medium text-right max-w-[220px]">
                    {selectedOrderForDetail.deliveryAddress}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'কুরিয়ার অংশীদার:' : 'Courier Partner:'}</span>
                  <span className="font-semibold">
                    {courierLabel(selectedOrderForDetail.courierName)}
                  </span>
                </div>
                {selectedOrderForDetail.trackingNumber && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">{isBn ? 'ট্র্যাকিং নম্বর:' : 'Tracking Number:'}</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {selectedOrderForDetail.trackingNumber}
                    </span>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                <span className="font-bold text-slate-900 dark:text-white block mb-1">
                  {isBn ? 'অর্ডার করা প্রোডাক্ট' : 'Ordered Items'} ({selectedOrderForDetail.items.length})
                </span>
                {selectedOrderForDetail.items.map((i, idx) => (
                  <div key={idx} className="flex justify-between text-xs">
                    <span>
                      {i.productName} × {i.quantity}
                    </span>
                    <span className="font-bold">{formatCurrency(i.total)}</span>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{isBn ? 'উপমোট:' : 'Subtotal:'}</span>
                  <span>{formatCurrency(selectedOrderForDetail.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>
                    {isBn ? 'কাস্টমারের কাছ থেকে ডেলিভারি চার্জ' : 'Delivery Charge from Customer'} (
                    {selectedOrderForDetail.deliveryPayer === 'Owner'
                      ? (isBn ? 'দোকান দিয়েছে' : 'Paid by Store')
                      : (isBn ? 'কাস্টমার দিয়েছেন' : 'Paid by Customer')}
                    ):
                  </span>
                  <span>{formatCurrency(selectedOrderForDetail.deliveryCharge)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm border-t border-indigo-200 dark:border-indigo-800 pt-1 text-slate-900 dark:text-white">
                  <span>{isBn ? 'সর্বমোট:' : 'Grand Total:'}</span>
                  <span className="text-indigo-600 dark:text-indigo-400">
                    {formatCurrency(selectedOrderForDetail.grandTotal)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const order = selectedOrderForDetail;
                  setSelectedOrderForDetail(null);
                  setSelectedOrderForInvoice(order);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-xl"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isBn ? 'ইনভয়েস ছাপুন' : 'Print Invoice'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
