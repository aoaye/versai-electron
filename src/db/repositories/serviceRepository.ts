import { eq, asc } from 'drizzle-orm'
import { getDb } from '../db'
import { services, serviceItems } from '../schema'

export interface ServiceItemInfo {
  id: string
  serviceId: string
  position: number
  itemType: string
  itemId: string | null
  notes: string | null
  createdAt: Date
  updatedAt: Date
}

export interface ServiceWithItems {
  id: string
  title: string
  description: string | null
  serviceDate: Date | null
  createdAt: Date
  updatedAt: Date
  items: ServiceItemInfo[]
}

/**
 * Fetch all service plans.
 */
export async function getAllServices(): Promise<Omit<ServiceWithItems, 'items'>[]> {
  const db = getDb()
  return db.select().from(services).all()
}

/**
 * Fetch a single service and all of its agenda items ordered by position.
 */
export async function getServiceById(id: string): Promise<ServiceWithItems | null> {
  const db = getDb()
  const service = await db.select().from(services).where(eq(services.id, id)).get()
  if (!service) return null

  const items = await db
    .select()
    .from(serviceItems)
    .where(eq(serviceItems.serviceId, id))
    .orderBy(asc(serviceItems.position))
    .all()

  return {
    ...service,
    items
  }
}

/**
 * Create a new service plan with its agenda items in a single transaction.
 */
export async function createService(
  serviceData: {
    id: string
    title: string
    description?: string | null
    serviceDate?: Date | null
    createdAt: Date
    updatedAt: Date
  },
  items: Omit<ServiceItemInfo, 'serviceId'>[] = []
): Promise<void> {
  const db = getDb()

  db.transaction((tx) => {
    tx.insert(services).values(serviceData).run()

    if (items.length > 0) {
      const values = items.map((item, index) => ({
        ...item,
        serviceId: serviceData.id,
        position: index
      }))
      tx.insert(serviceItems).values(values).run()
    }
  })
}

/**
 * Update a service plan and re-sync its agenda timeline order.
 */
export async function updateService(
  id: string,
  serviceData: Partial<{
    title: string
    description: string | null
    serviceDate: Date | null
    updatedAt: Date
  }>,
  items?: Omit<ServiceItemInfo, 'serviceId'>[]
): Promise<void> {
  const db = getDb()

  db.transaction((tx) => {
    if (Object.keys(serviceData).length > 0) {
      tx.update(services).set(serviceData).where(eq(services.id, id)).run()
    }

    if (items !== undefined) {
      // Clear old timeline items
      tx.delete(serviceItems).where(eq(serviceItems.serviceId, id)).run()

      if (items.length > 0) {
        const values = items.map((item, index) => ({
          ...item,
          serviceId: id,
          position: index
        }))
        tx.insert(serviceItems).values(values).run()
      }
    }
  })
}

/**
 * Delete a service plan from the database.
 */
export async function deleteService(id: string): Promise<void> {
  const db = getDb()
  await db.delete(services).where(eq(services.id, id)).run()
}
