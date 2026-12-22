import { prisma } from "../config/db.js";

// ──────────────────────────────────────────
// TYPES (any hata ke proper contract)
// ──────────────────────────────────────────
interface PaymentLogInput {
  amount: number;
  paymentFlow: "IN" | "OUT";
  paymentType: "RECHARGE" | "REFUND" | "FREE" | "ACTIVATION_CHARGE";
  paymentStatus?: "PENDING" | "SUCCESS" | "FAILED";
  paymentMedium: "UPI" | "CREDIT_CARD" | "DEBIT_CARD" | "SYSTEM";
  transactionId?: string;
  remarks?: string;
}

interface CreditLogInput {
  creditCount: number;
  creditFlow: "IN" | "OUT";
  creditType:
    | "USER_RECHARGE"
    | "ADMIN_RECHARGE"
    | "FREE_CREDIT"
    | "USAGE"
    | "EXPIRED"
    | "REFUND";
  remarks?: string;
  paymentLogId?: string;
}

interface CreateSubscriptionInput {
  orgId: string;
  plan: "FREE" | "BASIC" | "PRO" | "ENTERPRISE" | "SUBSCRIPTION_ACTIVATION";
  subscriptionStatus: boolean;
  startDate?: Date;
  endDate?: Date;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  totalAmount?: number;
  paymentLogs?: PaymentLogInput[];
  creditLogs?: CreditLogInput[];
}

// ──────────────────────────────────────────
// CREATE SUBSCRIPTION
// ──────────────────────────────────────────
export const createSubscription = async (
  subscriptionData: CreateSubscriptionInput
) => {
  try {
    const subscription = await prisma.$transaction(async (tx) => {
      const newSubscription = await tx.subscription.create({
        data: {
          orgId: subscriptionData.orgId,
          plan: subscriptionData.plan,
          subscriptionStatus: subscriptionData.subscriptionStatus,
          startDate: subscriptionData.startDate ?? null,
          endDate: subscriptionData.endDate ?? null,
          totalCredits: subscriptionData.totalCredits,
          usedCredits: subscriptionData.usedCredits,
          remainingCredits: subscriptionData.remainingCredits,
          totalAmount: subscriptionData.totalAmount ?? null,
        },
      });

      if (subscriptionData.paymentLogs?.length) {
        await tx.paymentLogs.createMany({
          data: subscriptionData.paymentLogs.map((p) => ({
            subscriptionId: newSubscription.id,
            amount: p.amount,
            paymentFlow: p.paymentFlow,
            paymentType: p.paymentType,        // required — pehle miss tha
            paymentStatus: p.paymentStatus ?? "PENDING",
            paymentMedium: p.paymentMedium,    // casing fix (PaymentMedium → paymentMedium)
            transactionId: p.transactionId ?? null,
            remarks: p.remarks ?? null,
          })),
        });
      }

      if (subscriptionData.creditLogs?.length) {
        await tx.creditLogs.createMany({
          data: subscriptionData.creditLogs.map((c) => ({
            subscriptionId: newSubscription.id,
            creditCount: c.creditCount,
            creditFlow: c.creditFlow,
            creditType: c.creditType,
            balanceBefore: 0,
            balanceAfter: subscriptionData.remainingCredits,
            remarks: c.remarks ?? null,
            paymentLogId: c.paymentLogId ?? null,
          })),
        });
      }

      return newSubscription; // ← pehle kuch return nahi hota tha → undefined
    });

    return subscription;
  } catch (err) {
    console.error("Error creating subscription:", err);
    throw err;
  }
};

// ──────────────────────────────────────────
// UPDATE SUBSCRIPTION (user side — plan + credits)
// ──────────────────────────────────────────
interface UpdateSubscriptionUserInput {
  orgId: string;
  subscriptionId: string;
  plan: CreateSubscriptionInput["plan"];
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  totalAmount?: number;
  paymentLogs?: PaymentLogInput[];
  creditLogs?: CreditLogInput[];
}

export const updateSubscriptionUser = async (
  subscriptionData: UpdateSubscriptionUserInput
) => {
  try {
    return await prisma.$transaction(async (tx) => {

      const existSubs = await tx.subscription.findUnique({
        where:{
          orgId: subscriptionData.orgId
        }
      });

      if(!existSubs){
        throw new Error("subcription not exist")
      }
      const updated = await tx.subscription.update({
        where: { id: existSubs.id },
        data: {
          plan: subscriptionData.plan,
          totalCredits: subscriptionData.totalCredits,
          usedCredits: subscriptionData.usedCredits,
          remainingCredits: subscriptionData.remainingCredits,
          totalAmount: subscriptionData.totalAmount ?? null,
        },
      });

      if (subscriptionData.paymentLogs?.length) {
        await tx.paymentLogs.createMany({
          data: subscriptionData.paymentLogs.map((p) => ({
            subscriptionId: existSubs.id,
            amount: p.amount,
            paymentFlow: p.paymentFlow,
            paymentType: p.paymentType,
            paymentStatus: p.paymentStatus ?? "PENDING",
            paymentMedium: p.paymentMedium,
            transactionId: p.transactionId ?? null,
            remarks: p.remarks ?? null,
          })),
        });
      }

      // bug tha: yahan creditLogs ke bajaye paymentLogs.length check ho raha tha
      if (subscriptionData.creditLogs?.length) {
        await tx.creditLogs.createMany({
          data: subscriptionData.creditLogs.map((c) => ({
            subscriptionId: subscriptionData.subscriptionId,
            creditCount: c.creditCount,
            creditFlow: c.creditFlow,
            creditType: c.creditType,
            balanceBefore: existSubs.remainingCredits,
            balanceAfter: subscriptionData.remainingCredits,
            remarks: c.remarks ?? null,
            paymentLogId: c.paymentLogId ?? null,
          })),
        });
      }

      return updated;
    });
  } catch (err) {
    throw err;
  }
};

// ──────────────────────────────────────────
// UPDATE SUBSCRIPTION (admin side — status/dates + latest payment)
// ──────────────────────────────────────────
interface UpdateSubscriptionAdminInput {
  orgId: string;
  subscriptionId: string;
  subscriptionStatus: boolean;
  startDate?: Date;
  endDate?: Date;
  payment?: {
    paymentStatus: "PENDING" | "SUCCESS" | "FAILED";
    transactionId?: string;
    remarks?: string;
  }[];
}

export const updateSubscriptionAdmin = async (
  subscriptionData: UpdateSubscriptionAdminInput
) => {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { orgId: subscriptionData.orgId },
        data: {
          subscriptionStatus: subscriptionData.subscriptionStatus,
          startDate: subscriptionData.startDate ?? null,
          endDate: subscriptionData.endDate ?? null,
        },
      });

      if (subscriptionData.payment?.length) {
        // findFirst ab loop ke BAHAR (pehle har iteration me same record milta tha)
        const latest = await tx.paymentLogs.findFirst({
          where: { subscriptionId: subscriptionData.subscriptionId },
          orderBy: { createdAt: "desc" },
        });

        if (!latest) {
          throw new Error(
            `No payment log found for subscription ${subscriptionData.subscriptionId}`
          );
        }

        // sirf latest payment ko update — ek hi ki update karni hai to [0] le lo
        const pay = subscriptionData.payment[0];
        await tx.paymentLogs.update({
          where: { id: latest.id },
          data: {
            paymentStatus: pay?.paymentStatus ?? "PENDING",
            transactionId: pay?.transactionId ?? null,
            remarks: pay?.remarks ?? null,
          },
        });
      }
    });
  } catch (error) {
    throw error;
  }
};

// ──────────────────────────────────────────
// CREATE CREDIT (usage deduction / adjustment)
// ──────────────────────────────────────────
interface CreateCreditInput {
  orgId: string;
  subscriptionId: string;
  usedCredits: number;
  remainingCredits: number;
  creditLogs?: CreditLogInput[];
}

export const createCredit = async (orgId: string, creditLOG: CreditLogInput) => {
  return prisma.$transaction(async (tx)=>{
    const checkOrgSubs = await tx.subscription.findUnique({
        where:{
            orgId: orgId
        }
    });

    if(!checkOrgSubs){
        throw new Error("organization does not exist!")
    }

    let usedCredit = checkOrgSubs.usedCredits;
    let remainigCredit = checkOrgSubs.remainingCredits;
    let totalCredits = checkOrgSubs.totalCredits;

    if(creditLOG.creditFlow === "IN"){
      totalCredits += creditLOG.creditCount;
      remainigCredit += creditLOG.creditCount
    }else{
      if(creditLOG.creditCount>remainigCredit){
        throw new Error("Insufficient Credit")
      }
      usedCredit += creditLOG.creditCount;
      remainigCredit -= creditLOG.creditCount
    }

    await tx.creditLogs.create({
      data:{
        subscriptionId: checkOrgSubs.id,
        creditCount: creditLOG.creditCount,
        creditType: creditLOG.creditType,
        creditFlow: creditLOG.creditFlow,
        balanceBefore: checkOrgSubs.remainingCredits,
        balanceAfter: remainigCredit,
        remarks: creditLOG.remarks ?? null,
        paymentLogId: creditLOG.paymentLogId ?? null
      }
    });

    await tx.subscription.update({
      where:{
        id: checkOrgSubs.id
      },
      data:{
        remainingCredits: remainigCredit,
        usedCredits: usedCredit,
        totalCredits: totalCredits
      }
    })
  })
    
};

// ──────────────────────────────────────────
// GET SUBSCRIPTION
// ──────────────────────────────────────────
export const getSubcription = async (orgId: string) => {
  return await prisma.subscription.findFirst({
    where: { orgId },
    include: {
      paymentLogs: true,
      creditLogs: true,
    },
  });
};