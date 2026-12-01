import { prisma } from '../utils/prisma.js';
import { badInput, optionalBoolean, text } from '../utils/input.js';

const oldest = [{ createdAt: 'asc' }, { id: 'asc' }];
const required = ['firstName', 'lastName', 'line1', 'city', 'postalCode', 'country'];

function addressFields(body, partial) {
  const fields = {};
  for (const key of required) {
    if (!partial || body[key] !== undefined) fields[key] = text(body[key], key);
  }
  for (const key of ['label', 'line2', 'state', 'phone']) {
    if (body[key] === undefined) continue;
    if (body[key] !== null && typeof body[key] !== 'string') throw badInput('Invalid ' + key);
    fields[key] = body[key]?.trim() || null;
  }
  if (body.isDefault !== undefined) fields.isDefault = optionalBoolean(body.isDefault, 'isDefault');
  if (!Object.keys(fields).length) throw badInput('No address changes supplied');
  return fields;
}

export function listActiveAddresses(userId) {
  return prisma.address.findMany({ where: { userId, archivedAt: null }, orderBy: [{ isDefault: 'desc' }, ...oldest] });
}

async function changeAddressBook(userId, change) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
    return change(tx, { userId, archivedAt: null });
  });
}

async function findActive(tx, where, id) {
  const address = await tx.address.findFirst({ where: { ...where, id } });
  if (!address) throw Object.assign(new Error('Address not found'), { statusCode: 404 });
  return address;
}

export function saveAddress(userId, body, id) {
  const data = addressFields(body, Boolean(id));
  return changeAddressBook(userId, async (tx, where) => {
    const current = id && await findActive(tx, where, id);
    if (data.isDefault) {
      await tx.address.updateMany({ where: { ...where, isDefault: true }, data: { isDefault: false } });
    } else if (current?.isDefault) {
      // A default stays selected until a replacement is chosen or this address is removed.
      data.isDefault = true;
    } else if (!await tx.address.findFirst({ where: { ...where, isDefault: true }, select: { id: true } })) {
      data.isDefault = true;
    }
    return id ? tx.address.update({ where: { id }, data }) : tx.address.create({ data: { ...data, userId } });
  });
}

export function archiveAddress(userId, id) {
  return changeAddressBook(userId, async (tx, where) => {
    const current = await findActive(tx, where, id);
    await tx.address.update({ where: { id }, data: { archivedAt: new Date(), isDefault: false } });
    if (current.isDefault) {
      const next = await tx.address.findFirst({ where, orderBy: oldest, select: { id: true } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}

