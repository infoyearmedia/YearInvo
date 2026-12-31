import { AppNotification, Customer, Language, Product, Sale, NotificationType, NotificationPriority, SubscriptionRequest, UserProfile } from '../types';
import { supabase } from '../lib/supabase';

export interface GenerateNotificationsParams {
  products: Product[];
  customers: Customer[];
  sales?: Sale[];
  manualNotifications?: AppNotification[];
  readMap?: Record<string, boolean>;
  formatCurrency?: (amount: number) => string;
  language?: Language;
  storeId?: string;
}

const DEFAULT_MIN_STOCK_THRESHOLD = 5;

/**
 * Priority weighting for sorting: Critical (3) > Warning (2) > Info (1)
 */
export const PRIORITY_WEIGHT: Record<NotificationPriority, number> = {
  critical: 3,
  warning: 2,
  info: 1,
};

/**
 * Multi-language strings dictionary for Notification System
 */
const NOTIF_STRINGS: Record<
  Language,
  {
    titles: Record<string, string>;
    types: Record<string, string>;
    priorities: Record<NotificationPriority, string>;
  }
> = {
  en: {
    titles: {
      out_of_stock: 'Out of Stock',
      low_stock: 'Low Stock',
      expiring_soon: 'Expiring Soon',
      expired: 'Expired Product',
      pending_due: 'Pending Payment',
      overdue_due: 'Overdue Payment',
      subscription: 'Subscription Alert',
      system: 'System Notification',
      report: 'Business Report',
      due: 'Pending Payment',
    },
    types: {
      critical: 'Critical',
      warning: 'Warning',
      info: 'Info',
    },
    priorities: {
      critical: 'Critical',
      warning: 'Warning',
      info: 'Info',
    },
  },
  bn: {
    titles: {
      out_of_stock: 'স্টক শেষ',
      low_stock: 'কম স্টক',
      expiring_soon: 'মেয়াদ শেষ হওয়ার পথে',
      expired: 'মেয়াদ শেষ',
      pending_due: 'বাকি পেমেন্ট',
      overdue_due: 'এক্সপায়ার্ড বাকি',
      subscription: 'সাবস্ক্রিপশন বার্তা',
      system: 'সিস্টেম বার্তা',
      report: 'বিজনেস রিপোর্ট',
      due: 'বাকি পেমেন্ট',
    },
    types: {
      critical: 'জরুরি',
      warning: 'অ্যালার্ট',
      info: 'তথ্য',
    },
    priorities: {
      critical: 'জরুরি',
      warning: 'অ্যালার্ট',
      info: 'তথ্য',
    },
  },
  hi: {
    titles: {
      out_of_stock: 'स्टॉक खत्म',
      low_stock: 'कम स्टॉक',
      expiring_soon: 'जल्द समाप्त होने वाला',
      expired: 'समाप्त उत्पाद',
      pending_due: 'लंबित भुगतान',
      overdue_due: 'अतिदेय भुगतान',
      subscription: 'सदस्यता सूचना',
      system: 'सिस्टम सूचना',
      report: 'व्यापार रिपोर्ट',
      due: 'लंबित भुगतान',
    },
    types: {
      critical: 'गंभीर',
      warning: 'चेतावनी',
      info: 'सूचना',
    },
    priorities: {
      critical: 'गंभीर',
      warning: 'चेतावनी',
      info: 'सूचना',
    },
  },
  ar: {
    titles: {
      out_of_stock: 'نفد المخزون',
      low_stock: 'مخزون منخفض',
      expiring_soon: 'ينتهي قريباً',
      expired: 'منتج منتهي الصلاحية',
      pending_due: 'دفعة معلقة',
      overdue_due: 'دفعة متأخرة',
      subscription: 'تنبيه الاشتراك',
      system: 'إشعار النظام',
      report: 'تقرير الأعمال',
      due: 'دفعة معلقة',
    },
    types: {
      critical: 'حرج',
      warning: 'تحذير',
      info: 'معلومات',
    },
    priorities: {
      critical: 'حرج',
      warning: 'تحذير',
      info: 'معلومات',
    },
  },
  es: {
    titles: {
      out_of_stock: 'Agotado',
      low_stock: 'Stock Bajo',
      expiring_soon: 'Por Caducar',
      expired: 'Producto Caducado',
      pending_due: 'Pago Pendiente',
      overdue_due: 'Pago Vencido',
      subscription: 'Alerta de Suscripción',
      system: 'Notificación del Sistema',
      report: 'Informe Comercial',
      due: 'Pago Pendiente',
    },
    types: {
      critical: 'Crítico',
      warning: 'Advertencia',
      info: 'Información',
    },
    priorities: {
      critical: 'Crítico',
      warning: 'Advertencia',
      info: 'Información',
    },
  },
  fr: {
    titles: {
      out_of_stock: 'Rupture de Stock',
      low_stock: 'Stock Faible',
      expiring_soon: 'Expire Bientôt',
      expired: 'Produit Expiré',
      pending_due: 'Paiement en Attente',
      overdue_due: 'Paiement en Retard',
      subscription: 'Alerte Abonnement',
      system: 'Notification Système',
      report: 'Rapport Commercial',
      due: 'Paiement en Attente',
    },
    types: {
      critical: 'Critique',
      warning: 'Avertissement',
      info: 'Information',
    },
    priorities: {
      critical: 'Critique',
      warning: 'Avertissement',
      info: 'Information',
    },
  },
  ur: {
    titles: {
      out_of_stock: 'اسٹاک ختم',
      low_stock: 'کم اسٹاک',
      expiring_soon: 'جلد ختم ہونے والی میعاد',
      expired: 'میعاد ختم شدہ پروڈکٹ',
      pending_due: 'واجب الادا رقم',
      overdue_due: 'میعاد گزری رقم',
      subscription: 'سبسکرپشن الرٹ',
      system: 'سسٹم نوٹیفکیشن',
      report: 'کاروباری رپورٹ',
      due: 'واجب الادا رقم',
    },
    types: {
      critical: 'انتہائی اہم',
      warning: 'انتباہ',
      info: 'معلومات',
    },
    priorities: {
      critical: 'انتہائی اہم',
      warning: 'انتباہ',
      info: 'معلومات',
    },
  },
};

/**
 * Format a localized title for any notification type
 */
export function getLocalizedTitle(type: string, lang: Language = 'en'): string {
  const langTable = NOTIF_STRINGS[lang] || NOTIF_STRINGS.en;
  return langTable.titles[type] || NOTIF_STRINGS.en.titles[type] || 'Notification';
}

/**
 * Format localized content (Title & Message) for a notification item dynamically
 */
export function getNotificationContent(
  notif: AppNotification,
  lang: Language = 'en',
  formatCurrencyFn?: (amount: number) => string
): { title: string; message: string } {
  const meta = notif.meta || {};
  const productName = meta.productName || 'Product';
  const stock = meta.stock ?? 0;
  const threshold = meta.threshold ?? DEFAULT_MIN_STOCK_THRESHOLD;
  const diffDays = meta.diffDays ?? 0;
  const expiryDate = meta.expiryDate || '';
  const customerName = meta.customerName || 'Customer';
  const dueAmount = meta.dueAmount ?? 0;
  const formattedDue = formatCurrencyFn ? formatCurrencyFn(dueAmount) : `৳${dueAmount}`;

  // Generated alerts (stock/due/expiry) get the localized generic
  // title; manual notices (broadcast, subscription, system) keep
  // the title they were sent with — otherwise a broadcast's own
  // title would be replaced by "System Notification".
  const generatedTypes = [
    'out_of_stock', 'low_stock', 'expiring_soon', 'expired',
    'pending_due', 'overdue_due', 'due',
  ];
  const title = generatedTypes.includes(notif.type)
    ? getLocalizedTitle(notif.type, lang)
    : (lang === 'bn' && notif.titleBn) || notif.title || getLocalizedTitle(notif.type, lang);

  let message = notif.message;

  switch (notif.type) {
    case 'out_of_stock':
      if (lang === 'bn') {
        message = `"${productName}" প্রোডাক্টটির স্টক শেষ হয়ে গেছে।`;
      } else if (lang === 'hi') {
        message = `उत्पाद "${productName}" का स्टॉक खत्म हो गया है।`;
      } else if (lang === 'ar') {
        message = `المنتج "${productName}" نفد من المخزون تماماً.`;
      } else if (lang === 'ur') {
        message = `پروڈکٹ "${productName}" کا اسٹاک ختم ہو چکا ہے۔`;
      } else if (lang === 'es') {
        message = `El producto "${productName}" está completamente agotado.`;
      } else if (lang === 'fr') {
        message = `Le produit "${productName}" est en rupture de stock.`;
      } else {
        message = `Product "${productName}" is out of stock.`;
      }
      break;

    case 'low_stock':
      if (lang === 'bn') {
        message = `"${productName}" এর স্টক শেষের পথে (মাত্র ${stock} / ${threshold} টি অবশিষ্ট)।`;
      } else if (lang === 'hi') {
        message = `उत्पाद "${productName}" का स्टॉक कम है (केवल ${stock} / ${threshold} शेष)।`;
      } else if (lang === 'ar') {
        message = `مخزون المنتج "${productName}" منخفض (${stock} / ${threshold} متبقي).`;
      } else if (lang === 'ur') {
        message = `پروڈکٹ "${productName}" کا اسٹاک کم ہے (صرف ${stock} / ${threshold} باقی)۔`;
      } else if (lang === 'es') {
        message = `El producto "${productName}" tiene poco stock (${stock} / ${threshold} restantes).`;
      } else if (lang === 'fr') {
        message = `Le produit "${productName}" est en stock faible (${stock} / ${threshold} restants).`;
      } else {
        message = `Product "${productName}" is running low on stock (${stock} / ${threshold} left).`;
      }
      break;

    case 'expiring_soon': {
      const daysText = diffDays === 0 ? 'today' : `${diffDays} day${diffDays > 1 ? 's' : ''}`;
      if (lang === 'bn') {
        message = `"${productName}" এর মেয়াদ ${diffDays === 0 ? 'আজকেই' : `${diffDays} দিনের মধ্যে`} শেষ হবে (${expiryDate})।`;
      } else if (lang === 'hi') {
        message = `उत्पाद "${productName}" ${diffDays === 0 ? 'आज' : `${diffDays} दिनों में`} समाप्त होगा (${expiryDate})।`;
      } else if (lang === 'ar') {
        message = `المنتج "${productName}" سينتهي ${diffDays === 0 ? 'اليوم' : `خلال ${diffDays} أيام`} (${expiryDate}).`;
      } else if (lang === 'ur') {
        message = `پروڈکٹ "${productName}" کی میعاد ${diffDays === 0 ? 'آج' : `${diffDays} دنوں میں`} ختم ہو جائے گی (${expiryDate})۔`;
      } else if (lang === 'es') {
        message = `El producto "${productName}" caducará ${diffDays === 0 ? 'hoy' : `en ${diffDays} días`} (${expiryDate}).`;
      } else if (lang === 'fr') {
        message = `Le produit "${productName}" expirera ${diffDays === 0 ? "aujourd'hui" : `dans ${diffDays} jours`} (${expiryDate}).`;
      } else {
        message = `Product "${productName}" will expire ${diffDays === 0 ? 'today' : `in ${daysText}`} (${expiryDate}).`;
      }
      break;
    }

    case 'expired':
      if (lang === 'bn') {
        message = `"${productName}" প্রোডাক্টটির মেয়াদ ${expiryDate} তারিখে শেষ হয়েছে।`;
      } else if (lang === 'hi') {
        message = `उत्पाद "${productName}" ${expiryDate} को समाप्त हो चुका है।`;
      } else if (lang === 'ar') {
        message = `انتهت صلاحية المنتج "${productName}" بتاريخ ${expiryDate}.`;
      } else if (lang === 'ur') {
        message = `پروڈکٹ "${productName}" کی میعاد ${expiryDate} کو ختم ہو چکی ہے۔`;
      } else if (lang === 'es') {
        message = `El producto "${productName}" ha caducado el ${expiryDate}.`;
      } else if (lang === 'fr') {
        message = `Le produit "${productName}" a expiré le ${expiryDate}.`;
      } else {
        message = `Product "${productName}" has expired on ${expiryDate}.`;
      }
      break;

    case 'pending_due':
    case 'due':
      if (lang === 'bn') {
        message = `কাস্টমার "${customerName}" এর ${formattedDue} বকেয়া রয়েছে।`;
      } else if (lang === 'hi') {
        message = `ग्राहक "${customerName}" का ${formattedDue} भुगतान लंबित है।`;
      } else if (lang === 'ar') {
        message = `العميل "${customerName}" لديه دفعة معلقة بقيمة ${formattedDue}.`;
      } else if (lang === 'ur') {
        message = `گاہک "${customerName}" کے ذمے ${formattedDue} کا بقایا واجب الادا ہے۔`;
      } else if (lang === 'es') {
        message = `El cliente "${customerName}" tiene un pago pendiente de ${formattedDue}.`;
      } else if (lang === 'fr') {
        message = `Le client "${customerName}" a un paiement en attente de ${formattedDue}.`;
      } else {
        message = `Customer "${customerName}" has a pending payment of ${formattedDue}.`;
      }
      break;

    case 'overdue_due':
      if (lang === 'bn') {
        message = `কাস্টমার "${customerName}" এর ${formattedDue} বাকির মেয়াদ উত্তীর্ণ হয়েছে।`;
      } else if (lang === 'hi') {
        message = `ग्राहक "${customerName}" का ${formattedDue} अतिदेय भुगतान है।`;
      } else if (lang === 'ar') {
        message = `العميل "${customerName}" لديه دفعة متأخرة بقيمة ${formattedDue}.`;
      } else if (lang === 'ur') {
        message = `گاہک "${customerName}" کی ${formattedDue} کی واجب الادا رقم کی تاریخ گزر چکی ہے۔`;
      } else if (lang === 'es') {
        message = `El cliente "${customerName}" tiene un pago vencido de ${formattedDue}.`;
      } else if (lang === 'fr') {
        message = `Le client "${customerName}" a un paiement en retard de ${formattedDue}.`;
      } else {
        message = `Customer "${customerName}" has an overdue payment of ${formattedDue}.`;
      }
      break;

    default:
      if (lang === 'bn' && notif.messageBn) {
        message = notif.messageBn;
      }
      break;
  }

  return { title, message };
}

/**
 * Sort notifications: Critical -> Warning -> Info, then Unread before Read, then Newest first
 */
export function sortNotifications(items: AppNotification[]): AppNotification[] {
  return [...items].sort((a, b) => {
    // 1. Unread first
    if (!a.read && b.read) return -1;
    if (a.read && !b.read) return 1;

    // 2. Priority weight (Critical > Warning > Info)
    const weightA = PRIORITY_WEIGHT[a.priority] || 1;
    const weightB = PRIORITY_WEIGHT[b.priority] || 1;
    if (weightA !== weightB) {
      return weightB - weightA;
    }

    // 3. Newest date/createdAt first
    const timeA = new Date(a.createdAt || a.date).getTime() || 0;
    const timeB = new Date(b.createdAt || b.date).getTime() || 0;
    return timeB - timeA;
  });
}

/**
 * Pure generator function to re-evaluate conditions and build active notifications
 */
export function generateSystemNotifications({
  products = [],
  customers = [],
  sales = [],
  manualNotifications = [],
  readMap = {},
  formatCurrency,
  language = 'en',
}: GenerateNotificationsParams): AppNotification[] {
  const generated: AppNotification[] = [];
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const todayIsoDate = today.toISOString().split('T')[0];

  let lowStockCount = 0;
  let outOfStockCount = 0;
  let expiringCount = 0;
  let expiredCount = 0;
  let pendingDueCount = 0;
  let overdueDueCount = 0;

  // 1. PRODUCTS EVALUATION: Low stock, Out of Stock, Expiry
  products.forEach((p) => {
    if (!p || !p.id) return;

    const threshold = p.minStockAlert && p.minStockAlert > 0 ? p.minStockAlert : DEFAULT_MIN_STOCK_THRESHOLD;
    const currentStock = typeof p.currentStock === 'number' ? p.currentStock : 0;

    // A. Out of Stock (Critical)
    if (currentStock <= 0) {
      outOfStockCount++;
      const id = `out_of_stock_${p.id}`;
      const isRead = Boolean(readMap[id]);
      const notif: AppNotification = {
        id,
        type: 'out_of_stock',
        priority: 'critical',
        title: 'Out of Stock',
        titleBn: 'স্টক শেষ',
        message: `Product "${p.name}" is out of stock.`,
        messageBn: `"${p.name}" প্রোডাক্টটির স্টক শেষ হয়ে গেছে।`,
        date: todayIsoDate,
        createdAt: p.createdAt || today.toISOString(),
        read: isRead,
        entityId: p.id,
        entityType: 'product',
        linkTab: 'stock',
        meta: {
          productName: p.name,
          stock: currentStock,
          threshold,
        },
      };
      generated.push(notif);
    }
    // B. Low Stock (Warning)
    else if (currentStock <= threshold) {
      lowStockCount++;
      const id = `low_stock_${p.id}`;
      const isRead = Boolean(readMap[id]);
      const notif: AppNotification = {
        id,
        type: 'low_stock',
        priority: 'warning',
        title: 'Low Stock',
        titleBn: 'কম স্টক',
        message: `Product "${p.name}" is running low on stock (${currentStock} / ${threshold} left).`,
        messageBn: `"${p.name}" এর স্টক শেষের পথে (মাত্র ${currentStock} / ${threshold} টি অবশিষ্ট)।`,
        date: todayIsoDate,
        createdAt: p.createdAt || today.toISOString(),
        read: isRead,
        entityId: p.id,
        entityType: 'product',
        linkTab: 'stock',
        meta: {
          productName: p.name,
          stock: currentStock,
          threshold,
        },
      };
      generated.push(notif);
    }

    // C. Expiration Date Check (Expired vs. Expiring Soon)
    if (p.expiryDate && p.expiryDate.trim()) {
      const expParts = p.expiryDate.trim().split('-');
      if (expParts.length === 3) {
        const expYear = parseInt(expParts[0], 10);
        const expMonth = parseInt(expParts[1], 10) - 1;
        const expDay = parseInt(expParts[2], 10);
        const expTime = new Date(expYear, expMonth, expDay).getTime();

        if (!isNaN(expTime)) {
          const diffMs = expTime - todayMidnight;
          const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

          // Expired (Critical)
          if (diffDays < 0) {
            expiredCount++;
            const id = `expired_${p.id}_${p.expiryDate}`;
            const isRead = Boolean(readMap[id]);
            const notif: AppNotification = {
              id,
              type: 'expired',
              priority: 'critical',
              title: 'Expired Product',
              titleBn: 'মেয়াদ শেষ',
              message: `Product "${p.name}" has expired on ${p.expiryDate}.`,
              messageBn: `"${p.name}" প্রোডাক্টটির মেয়াদ ${p.expiryDate} তারিখে শেষ হয়েছে।`,
              date: todayIsoDate,
              createdAt: p.createdAt || today.toISOString(),
              read: isRead,
              entityId: p.id,
              entityType: 'product',
              linkTab: 'expired',
              meta: {
                productName: p.name,
                expiryDate: p.expiryDate,
                diffDays,
              },
            };
            generated.push(notif);
          }
          // Expiring Soon (Warning, <= 30 days)
          else if (diffDays <= 30) {
            expiringCount++;
            const id = `expiring_soon_${p.id}_${p.expiryDate}`;
            const isRead = Boolean(readMap[id]);
            const daysText = diffDays === 0 ? 'today' : `in ${diffDays} day${diffDays > 1 ? 's' : ''}`;
            const notif: AppNotification = {
              id,
              type: 'expiring_soon',
              priority: 'warning',
              title: 'Expiring Soon',
              titleBn: 'মেয়াদ শেষ হওয়ার পথে',
              message: `Product "${p.name}" will expire ${daysText} (${p.expiryDate}).`,
              messageBn: `"${p.name}" এর মেয়াদ ${diffDays === 0 ? 'আজকেই' : `${diffDays} দিনের মধ্যে`} শেষ হবে (${p.expiryDate})।`,
              date: todayIsoDate,
              createdAt: p.createdAt || today.toISOString(),
              read: isRead,
              entityId: p.id,
              entityType: 'product',
              linkTab: 'expired',
              meta: {
                productName: p.name,
                expiryDate: p.expiryDate,
                diffDays,
              },
            };
            generated.push(notif);
          }
        }
      }
    }
  });

  // 2. CUSTOMERS EVALUATION: Pending Dues & Overdue Balances
  customers.forEach((c) => {
    if (!c || !c.id) return;
    const dueAmount = typeof c.dueAmount === 'number' ? c.dueAmount : 0;
    if (dueAmount <= 0) return;

    // Check if any sale for this customer is older than 30 days or marked overdue
    const customerSales = sales.filter((s) => s.customerId === c.id && s.dueAmount > 0);
    let isOverdue = false;
    let overdueDays = 0;

    for (const s of customerSales) {
      if (s.date) {
        const saleTime = new Date(s.date).getTime();
        if (!isNaN(saleTime)) {
          const daysOld = Math.floor((todayMidnight - saleTime) / (1000 * 60 * 60 * 24));
          if (daysOld >= 30) {
            isOverdue = true;
            overdueDays = Math.max(overdueDays, daysOld);
            break;
          }
        }
      }
    }

    const formattedAmount = formatCurrency ? formatCurrency(dueAmount) : `৳${dueAmount}`;

    if (isOverdue) {
      overdueDueCount++;
      const id = `overdue_due_${c.id}`;
      const isRead = Boolean(readMap[id]);
      const notif: AppNotification = {
        id,
        type: 'overdue_due',
        priority: 'critical',
        title: 'Overdue Payment',
        titleBn: 'এক্সপায়ার্ড বাকি',
        message: `Customer "${c.name}" has an overdue payment of ${formattedAmount}.`,
        messageBn: `কাস্টমার "${c.name}" এর ${formattedAmount} বাকির মেয়াদ উত্তীর্ণ হয়েছে।`,
        date: todayIsoDate,
        createdAt: c.createdAt || today.toISOString(),
        read: isRead,
        entityId: c.id,
        entityType: 'customer',
        linkTab: 'due',
        meta: {
          customerName: c.name,
          dueAmount,
          phone: c.phone,
          overdueDays,
        },
      };
      generated.push(notif);
    } else {
      pendingDueCount++;
      const id = `pending_due_${c.id}`;
      const isRead = Boolean(readMap[id]);
      const notif: AppNotification = {
        id,
        type: 'pending_due',
        priority: 'info',
        title: 'Pending Payment',
        titleBn: 'বাকি পেমেন্ট',
        message: `Customer "${c.name}" has a pending payment of ${formattedAmount}.`,
        messageBn: `কাস্টমার "${c.name}" এর ${formattedAmount} বকেয়া রয়েছে।`,
        date: todayIsoDate,
        createdAt: c.createdAt || today.toISOString(),
        read: isRead,
        entityId: c.id,
        entityType: 'customer',
        linkTab: 'due',
        meta: {
          customerName: c.name,
          dueAmount,
          phone: c.phone,
        },
      };
      generated.push(notif);
    }
  });

  // 3. COMBINE WITH MANUAL/SYSTEM NOTIFICATIONS (Subscription, System Announcements)
  const manualNotifs = manualNotifications
    .filter((m) => {
      // Exclude stale auto-generated notifications that might have been saved in state
      return (
        !m.id.startsWith('low_stock_') &&
        !m.id.startsWith('out_of_stock_') &&
        !m.id.startsWith('expiring_soon_') &&
        !m.id.startsWith('expired_') &&
        !m.id.startsWith('pending_due_') &&
        !m.id.startsWith('overdue_due_')
      );
    })
    .map((m) => ({
      ...m,
      read: Boolean(readMap[m.id] || m.read),
    }));

  // Dedupe by id: a platform-owner alert can arrive both as a
  // durable cloud row (DB trigger) and synthesized live from the
  // users / subscription_requests the owner already polls.
  const byId = new Map<string, AppNotification>();
  [...manualNotifs, ...generated].forEach((n) => {
    const prev = byId.get(n.id);
    byId.set(n.id, prev ? { ...prev, ...n, read: Boolean(prev.read || n.read) } : n);
  });
  const sorted = sortNotifications([...byId.values()]);

  // 4. DEVELOPMENT DEBUG LOGGING (Requirement 27)
  if (
    typeof window !== 'undefined' &&
    (Boolean((import.meta as any)?.env?.DEV) || window.location.hostname === 'localhost')
  ) {
    console.log(
      `%c[NOTIFICATION DEBUG]%c Checked conditions: Out of Stock (${outOfStockCount}), Low Stock (${lowStockCount}), Expiring Soon (${expiringCount}), Expired (${expiredCount}), Pending Due (${pendingDueCount}), Overdue (${overdueDueCount}). Total: ${sorted.length} active (${sorted.filter((n) => !n.read).length} unread).`,
      'color: #ff5c01; font-weight: bold;',
      'color: inherit;'
    );
  }

  return sorted;
}


// ========================================================
// Platform-owner alerts (Boss 2026-12-31): new account/store
// signup, subscription request and payment request must reach
// the Owner Panel + bell (+ phone notification when enabled).
// The owner client already polls/realtime-loads all users and
// all subscription requests, so these alerts are synthesized
// live with stable dedupe ids; the DB trigger migration
// (supabase/migration-2026-12-31-owner-notifications.sql)
// writes durable rows with the SAME ids, and the generator
// dedupes by id when both arrive. Priority 'warning' makes
// them eligible for device notifications.
// ========================================================

export const OWNER_ALERT_NEW_USER_DAYS = 30;

export function ownerSectionForNotification(
  n: AppNotification,
): 'users' | 'subscriptions' | 'notifications' | null {
  if (n.type !== 'platform' && !n.id.startsWith('owner_')) return null;
  const section = n.meta?.ownerSection;
  if (section === 'users' || section === 'subscriptions') return section;
  return 'notifications';
}

export function buildPlatformOwnerAlerts(
  users: UserProfile[],
  requests: SubscriptionRequest[],
  readMap: Record<string, boolean> = {},
  now: Date = new Date(),
): AppNotification[] {
  const alerts: AppNotification[] = [];
  const cutoff = now.getTime() - OWNER_ALERT_NEW_USER_DAYS * 24 * 60 * 60 * 1000;

  [...users]
    .filter((u) => {
      if (!u?.id) return false;
      if ((u.email || '').toLowerCase().trim() === 'yearinvo@gmail.com') return false;
      if (u.role === 'PlatformOwner') return false;
      const created = new Date(u.createdAt || '').getTime();
      return !isNaN(created) && created >= cutoff;
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 50)
    .forEach((u) => {
      const id = `owner_new_user_${u.id}`;
      const store = u.brandName || 'My Store';
      const who = u.ownerName || u.fullName || u.email || '';
      alerts.push({
        id,
        type: 'platform',
        priority: 'warning',
        title: 'New account opened',
        titleBn: 'নতুন অ্যাকাউন্ট খুলেছে',
        message: `${who} opened a new store "${store}" (${u.email || ''}).`,
        messageBn: `${who} নতুন স্টোর "${store}" খুলেছেন (${u.email || ''})।`,
        date: String(u.createdAt).split('T')[0],
        createdAt: u.createdAt,
        read: Boolean(readMap[id]),
        entityId: u.id,
        entityType: 'system',
        linkTab: 'owner',
        meta: { kind: 'new_account', ownerSection: 'users', email: u.email, storeName: store },
      });
    });

  requests
    .filter((r) => r && r.id && r.status === 'pending')
    .forEach((r) => {
      const id = `owner_sub_req_${r.id}`;
      const hasPayment = Boolean(String(r.transactionId || '').trim());
      const amountText = r.amount ? ` ${r.amount} ${r.currency || 'BDT'}` : '';
      const methodText = r.paymentMethod ? ` (${r.paymentMethod})` : '';
      alerts.push({
        id,
        type: 'platform',
        priority: 'warning',
        title: hasPayment ? 'Subscription payment request' : 'Subscription request',
        titleBn: hasPayment ? 'সাবস্ক্রিপশন পেমেন্ট রিকোয়েস্ট এসেছে' : 'সাবস্ক্রিপশন রিকোয়েস্ট এসেছে',
        message: `${r.brandName || r.userName || r.userEmail} requested the ${r.requestedPlan} plan (${r.billingCycle})${amountText}${methodText}${hasPayment ? `, TrxID ${r.transactionId}` : ''}. Approval is waiting in the Owner Panel.`,
        messageBn: `${r.brandName || r.userName || r.userEmail} ${r.requestedPlan} প্ল্যানের (${r.billingCycle}) সাবস্ক্রিপশন${hasPayment ? ' পেমেন্ট' : ''} রিকোয়েস্ট পাঠিয়েছেন${amountText}${methodText}${hasPayment ? `, TrxID ${r.transactionId}` : ''}। ওনার প্যানেলে অ্যাপ্রুভালের অপেক্ষায় আছে।`,
        date: String(r.requestDate || now.toISOString()).split('T')[0],
        createdAt: r.requestDate || now.toISOString(),
        read: Boolean(readMap[id]),
        entityId: r.id,
        entityType: 'subscription',
        linkTab: 'owner',
        meta: {
          kind: hasPayment ? 'payment_request' : 'subscription_request',
          ownerSection: 'subscriptions',
          email: r.userEmail,
          storeName: r.brandName,
          requestedPlan: r.requestedPlan,
          amount: r.amount,
          currency: r.currency,
          transactionId: r.transactionId,
        },
      });
    });

  return alerts;
}

// ========================================================
// Persistence (audit 30): manual/system notifications live in
// public.notifications so an approval notice reaches the
// customer's device, not only the approver's browser. The
// store_records copy (cloudSyncService 'notifications') keeps
// the read-map; these helpers mirror the notices themselves.
// All are best-effort: pre-migration they quietly no-op.
// ========================================================

const toNotificationRow = (ownerId: string, userId: string | null, n: AppNotification) => ({
  id: n.id,
  owner_id: ownerId,
  user_id: userId,
  title: n.title,
  message: n.message,
  type: n.type,
  priority: n.priority,
  is_read: Boolean(n.read),
  data: n,
  updated_at: new Date().toISOString(),
});

/** Persist one store's manual notifications. */
export async function saveNotificationsToCloud(
  ownerId: string,
  notifications: AppNotification[]
): Promise<boolean> {
  if (!ownerId || !notifications.length) return Boolean(ownerId);
  try {
    const { error } = await supabase
      .from('notifications')
      .upsert(notifications.map((n) => toNotificationRow(ownerId, null, n)));
    return !error;
  } catch {
    return false;
  }
}

/** Send a notice to a specific user (e.g. subscription approved). */
export async function createNotificationForUser(
  targetUserId: string,
  notification: AppNotification
): Promise<boolean> {
  if (!targetUserId) return false;
  try {
    const { error } = await supabase
      .from('notifications')
      .upsert([toNotificationRow(targetUserId, targetUserId, notification)]);
    return !error;
  } catch {
    return false;
  }
}

/** Notices addressed to this user or their store, newest first. */
export async function fetchNotificationsFromCloud(
  ownerId: string,
  userId?: string
): Promise<AppNotification[]> {
  try {
    let query = supabase
      .from('notifications')
      .select('data, is_read, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    query = userId && userId !== ownerId
      ? query.or(`owner_id.eq.${ownerId},user_id.eq.${userId}`)
      : query.eq('owner_id', ownerId);
    const { data, error } = await query;
    if (error || !data) return [];
    return data
      .map((row: any) => {
        const n = row.data as AppNotification;
        return n && n.id ? { ...n, read: Boolean(row.is_read || n.read) } : null;
      })
      .filter(Boolean) as AppNotification[];
  } catch {
    return [];
  }
}

export async function markNotificationReadInCloud(
  ownerId: string,
  notificationId: string
): Promise<void> {
  try {
    await supabase
      .from('notifications')
      .update({ is_read: true, updated_at: new Date().toISOString() })
      .eq('owner_id', ownerId)
      .eq('id', notificationId);
  } catch {
    /* best-effort */
  }
}

/**
 * Owner Panel broadcast: insert one notification row per
 * registered user into public.notifications (owner_id and
 * user_id both the recipient, so it shows in their in-app
 * notification list on next load). Platform-owner RLS allows
 * the insert. Throws on failure — with how many rows were
 * already sent — so the panel never claims success for a
 * broadcast that did not go out. Returns the recipient count.
 */
export async function broadcastNotificationToAllUsers(
  userIds: string[],
  notice: { title: string; message: string }
): Promise<number> {
  const recipients = [...new Set(userIds.filter(Boolean))];
  const title = notice.title.trim();
  const message = notice.message.trim();
  if (!title || !message) {
    throw new Error('Broadcast title and message are both required.');
  }
  if (!recipients.length) {
    throw new Error('No registered users to broadcast to yet.');
  }
  const now = new Date();
  const notification: AppNotification = {
    id: `broadcast_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    type: 'system',
    priority: 'info',
    title,
    message,
    date: now.toISOString().split('T')[0],
    createdAt: now.toISOString(),
    read: false,
    entityType: 'system',
  };
  const CHUNK = 200;
  let sent = 0;
  for (let i = 0; i < recipients.length; i += CHUNK) {
    const chunk = recipients.slice(i, i + CHUNK);
    const { error } = await supabase
      .from('notifications')
      .insert(chunk.map((id) => toNotificationRow(id, id, notification)));
    if (error) {
      throw new Error(
        sent > 0
          ? `Broadcast partially sent (${sent} of ${recipients.length}) before failing: ${error.message}`
          : `Broadcast failed, nothing was sent: ${error.message}`
      );
    }
    sent += chunk.length;
  }
  return sent;
}
