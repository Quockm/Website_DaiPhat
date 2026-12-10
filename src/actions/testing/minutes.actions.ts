"use server";

import { revalidatePath } from "next/cache";
import { requireModulePermission } from "@/lib/auth";
import type {
  TestingCatalogType,
  TestingSubsystemFilter,
} from "@/lib/testing-minutes-config";
import {
  addTestingCatalogItem,
  checkTestingExamData,
  deleteTestingArchiveRecord,
  deleteTestingCatalogItem,
  deleteTestingSourceFile,
  getTestingCatalogItems,
  getTestingMinutesExamDates,
  getTestingMinutesStudents,
  getTestingMinutesSystemStatus,
  listTestingArchiveRecords,
  mergeTestingShortCccd,
} from "@/lib/testing-minutes";

export async function fetchTestingMinutesStatusAction() {
  await requireModulePermission(["sat_hach"]);
  return await getTestingMinutesSystemStatus();
}

export async function fetchTestingExamDatesAction() {
  await requireModulePermission(["sat_hach"]);
  return await getTestingMinutesExamDates();
}

export async function fetchTestingCatalogAction() {
  await requireModulePermission(["sat_hach"]);
  return await getTestingCatalogItems();
}

export async function addTestingCatalogItemAction(params: {
  catalogType: TestingCatalogType;
  name: string;
  shortName?: string;
}) {
  await requireModulePermission(["sat_hach"]);
  const res = await addTestingCatalogItem(params);
  if (res.status === "success") {
    revalidatePath("/exams/testing/minutes");
  }
  return res;
}

export async function deleteTestingCatalogItemAction(id: number) {
  await requireModulePermission(["sat_hach"]);
  const res = await deleteTestingCatalogItem(id);
  if (res.status === "success") {
    revalidatePath("/exams/testing/minutes");
  }
  return res;
}

export async function fetchTestingStudentsWithQrAction(params?: {
  examDateParam?: string;
  subsystem?: TestingSubsystemFilter;
  search?: string;
  globalLookup?: boolean;
  limit?: number;
}) {
  await requireModulePermission(["sat_hach"]);
  return await getTestingMinutesStudents(params);
}

export async function fetchTestingArchivesAction(filters?: {
  examDate?: string;
  artifactType?: string;
  search?: string;
}) {
  await requireModulePermission(["sat_hach"]);
  return await listTestingArchiveRecords(filters);
}

export async function deleteTestingArchiveAction(id: number) {
  await requireModulePermission(["sat_hach"]);
  const res = await deleteTestingArchiveRecord(id);
  if (res.status === "success") {
    revalidatePath("/exams/testing/minutes");
  }
  return res;
}

export async function checkTestingExamDataAction(
  examDate: string,
  subsystem: TestingSubsystemFilter = "ALL"
) {
  await requireModulePermission(["sat_hach"]);
  return await checkTestingExamData(examDate, subsystem);
}

export async function mergeTestingShortCccdAction(
  sourceCccd: string,
  targetCccd: string
) {
  await requireModulePermission(["sat_hach"]);
  const res = await mergeTestingShortCccd(sourceCccd, targetCccd);
  if (res.status === "success") {
    revalidatePath("/exams/testing/minutes");
    revalidatePath("/exams/testing/students");
  }
  return res;
}

export async function deleteTestingSourceFileAction(filename: string) {
  await requireModulePermission(["sat_hach"]);
  const res = await deleteTestingSourceFile(filename);
  revalidatePath("/exams/testing/minutes");
  return res;
}
