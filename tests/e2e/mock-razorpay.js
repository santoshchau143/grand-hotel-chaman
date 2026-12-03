import { randomBytes } from "node:crypto";
import Razorpay from "razorpay";

if (process.env.RAZORPAY_KEY_ID !== "rzp_test_localfixture") {
  throw new Error("The Razorpay fixture requires isolated test credentials.");
}

const orders = new Map();

Razorpay.prototype.addResources = function addFixtureResources() {
  this.orders = {
    async create({ amount, currency }) {
      const id = "order_" + randomBytes(8).toString("hex");
      const order = { id, amount, currency, status: "created" };
      orders.set(id, order);
      return order;
    },
  };
  this.payments = {
    async fetch(id) {
      const match = /^pay_(upi|netbanking)([a-f0-9]{16})$/.exec(id);
      const order = match && orders.get("order_" + match[2]);
      if (!order) throw new Error("Unknown isolated Razorpay payment");
      return { id, method: match[1], order_id: order.id, amount: order.amount, currency: order.currency, status: "captured" };
    },
  };
};
