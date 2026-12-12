"use client";

import { useEffect, useState } from "react";
import ClientLayout from "@/components/layout/ClientLayout";
import { getClientByUserId } from "@/services/clientService";
import { getSubmittedReportsByClientId } from "@/services/reportService";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  enablePushNotifications,
  savePushSubscription,
  syncPushSubscription,
} from "@/services/notificationService";


export default function ClientDashboardPage() {
  const [name, setName] = useState("");
  const [client, setClient] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [reportCounts, setReportCounts] = useState<any>(null);
  const router = useRouter();

  
useEffect(() => {
  const storedName =
    localStorage.getItem("name") || "Client";

  setName(storedName);

  let isMounted = true;
  let isRefreshing = false;

  const loadData = async (isInitialLoad = false) => {
    // Avoid overlapping requests
    if (isRefreshing) return;

    // Skip background refresh when tab is inactive
    if (
      !isInitialLoad &&
      document.visibilityState !== "visible"
    ) {
      return;
    }

    isRefreshing = true;

    try {
      const userId = Number(
        localStorage.getItem("userId")
      );

      if (!userId) return;

      const clientData =
        await getClientByUserId(userId);

      if (!isMounted) return;

      // First request: latest 5 reports and total count
      const reportData =
        await getSubmittedReportsByClientId(
          clientData.id,
          0,
          5
        );

      // Fetch remaining pages for accurate status counts
      const totalPages = reportData.totalPages || 1;

      const remainingRequests = [];

      for (let page = 1; page < totalPages; page++) {
        remainingRequests.push(
          getSubmittedReportsByClientId(
            clientData.id,
            page,
            5
          )
        );
      }

      const remainingPages =
        await Promise.all(remainingRequests);

      if (!isMounted) return;

      const allReports = [
        ...(reportData.content || []),
        ...remainingPages.flatMap(
          (pageData) => pageData.content || []
        ),
      ];

      // Update UI after all requests succeed
      setClient(clientData);
      setReports(reportData.content || []);

      setReportCounts({
        ...reportData,
        totalElements: reportData.totalElements,
        normalReports: allReports.filter(
          (r) => r.status === "NORMAL"
        ).length,
        observationReports: allReports.filter(
          (r) => r.status === "OBSERVATION"
        ).length,
        incidentReports: allReports.filter(
          (r) => r.status === "INCIDENT"
        ).length,
      });

    } catch (error) {
      console.error(
        "Client dashboard refresh failed:",
        error
      );
    } finally {
      isRefreshing = false;
    }
  };

  // Initial load
  loadData(true);

  // Background refresh every 30 seconds
  const intervalId = setInterval(() => {
    loadData();
  }, 30000);

  return () => {
    isMounted = false;
    clearInterval(intervalId);
  };
}, []);


  // notification useEffect 


  useEffect(() => {
  let syncing = false;

  const syncNotifications = async () => {
    if (syncing) {
      return;
    }

    syncing = true;

    try {
      await syncPushSubscription();
    } catch (error) {
      console.error(
        "Push subscription sync failed:",
        error
      );
    } finally {
      syncing = false;
    }
  };

  // Client panel open hone par check
  syncNotifications();

  // Browser/PWA par wapas aane par check
  const handleVisibilityChange = () => {
    if (
      document.visibilityState === "visible"
    ) {
      syncNotifications();
    }
  };

  const handleFocus = () => {
    syncNotifications();
  };

  document.addEventListener(
    "visibilitychange",
    handleVisibilityChange
  );

  window.addEventListener(
    "focus",
    handleFocus
  );

  return () => {
    document.removeEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    window.removeEventListener(
      "focus",
      handleFocus
    );
  };
}, []);


  ///////////////////////////////////////////////////////////////

  
const reportList = Array.isArray(reports)
  ? reports
  : [];

const totalReports = reportCounts?.totalElements ?? 0;

const normalReports = reportCounts?.normalReports ?? 0;

const observationReports =
  reportCounts?.observationReports ?? 0;

const incidentReports =
  reportCounts?.incidentReports ?? 0;


  return (
    <ClientLayout>

      {/* Page Title */}
      <h1 className="text-3xl font-bold text-slate-800 mb-6">
        Client Dashboard
      </h1>

      {/* Welcome Card */}
      <div className="bg-white p-6 rounded-xl shadow mb-6 border-l-4 border-blue-600">
        <p className="text-lg font-medium text-slate-700">
          Welcome {name}
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">

        {/* Total Reports */}
        <div
            onClick={() => router.push("/client/reports")}
            className="
              bg-gradient-to-r
              from-blue-500
              to-blue-700
              text-white
              p-6
              rounded-xl
              shadow-lg
              hover:scale-105
              cursor-pointer
              transition
              duration-300">

            <h3 className="text-blue-100">
              Total Reports
            </h3>

            <p className="text-4xl font-bold mt-2">
              {totalReports}
            </p>

          </div>

        {/* Normal Reports */}
        <div
              onClick={() =>
                router.push("/client/reports?status=NORMAL")
              }
              className="
                bg-gradient-to-r
                from-green-500
                to-green-700
                text-white
                p-6
                rounded-xl
                shadow-lg
                hover:scale-105
                cursor-pointer
                transition
                duration-300">

              <h3 className="text-green-100">
                Normal Reports
              </h3>

              <p className="text-4xl font-bold mt-2">
                {normalReports}
              </p>

            </div>

        {/* Observation Reports */}
        <div
            onClick={() =>
              router.push("/client/reports?status=OBSERVATION")
            }
            className="
              bg-gradient-to-r
              from-yellow-400
              to-orange-500
              text-white
              p-6
              rounded-xl
              shadow-lg
              hover:scale-105
              cursor-pointer
              transition
              duration-300">

            <h3 className="text-yellow-100">
              Observation Reports
            </h3>

            <p className="text-4xl font-bold mt-2">
              {observationReports}
            </p>

          </div>

        {/* Incident Reports */}
        <div
              onClick={() =>
                router.push("/client/reports?status=INCIDENT")
              }
              className="
                bg-gradient-to-r
                from-red-500
                to-red-700
                text-white
                p-6
                rounded-xl
                shadow-lg
                hover:scale-105
                cursor-pointer
                transition
                duration-300">

              <h3 className="text-red-100">
                Incident Reports
              </h3>

              <p className="text-4xl font-bold mt-2">
                {incidentReports}
              </p>

            </div>

      </div>

      {/* Client Information */}
<div className="bg-white rounded-3xl shadow-lg border border-slate-200 p-6 mb-6">

  <div className="mb-6">
    <h2 className="text-2xl font-bold text-slate-800">
      Client Information
    </h2>

    <p className="text-slate-500 mt-1">
      Company & Contact Details
    </p>
  </div>

  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

    {/* Company */}
    <div className="bg-gradient-to-r from-blue-50 to-blue-100 rounded-2xl p-5 border border-blue-200 hover:shadow-lg transition-all duration-300">

      <div className="flex items-center gap-4">

        <div className="w-14 h-14 rounded-2xl bg-blue-200 text-white flex items-center justify-center text-2xl">
          🏢
        </div>

        <div>
          <p className="text-sm text-slate-500">
            Company Name
          </p>

          <p className="text-xl font-bold text-slate-800">
            {client?.companyName || "-"}
          </p>
        </div>

      </div>

    </div>

    {/* Contact */}
    <div className="bg-gradient-to-r from-green-50 to-green-100 rounded-2xl p-5 border border-green-200 hover:shadow-lg transition-all duration-300">

      <div className="flex items-center gap-4">

        <div className="w-14 h-14 rounded-2xl bg-green-200 text-white flex items-center justify-center text-2xl">
          👤
        </div>

        <div>
          <p className="text-sm text-slate-500">
            Company Owner Name
          </p>

          <p className="text-xl font-bold text-slate-800">
            {client?.contactPerson || "-"}
          </p>
        </div>

      </div>

    </div>

    {/* Email */}
    <div className="bg-gradient-to-r from-purple-50 to-purple-100 rounded-2xl p-5 border border-purple-200 hover:shadow-lg transition-all duration-300">

      <div className="flex items-center gap-4">

        <div className="w-14 h-14 rounded-2xl bg-purple-200 text-white flex items-center justify-center text-2xl">
          📧
        </div>

        <div className="min-w-0">
          <p className="text-sm text-slate-500">
            Email Address
          </p>

          <p className="text-base font-semibold text-slate-800 break-all">
            {client?.email || "-"}
          </p>
        </div>

      </div>

    </div>

    {/* Phone */}
    <div className="bg-gradient-to-r from-red-50 to-red-100 rounded-2xl p-5 border border-red-200 hover:shadow-lg transition-all duration-300">

      <div className="flex items-center gap-4">

        <div className="w-14 h-14 rounded-2xl bg-red-200 text-white flex items-center justify-center text-2xl">
          📞
        </div>

        <div>
          <p className="text-sm text-slate-500">
            Phone Number
          </p>

          <p className="text-xl font-bold text-slate-800">
            {client?.phone || "-"}
          </p>
        </div>

      </div>

    </div>

  </div>

</div>

  <div className="bg-white p-6 rounded-xl shadow mt-6 border border-slate-200">

  <div className="flex items-center justify-between mb-4">

    <h2 className="text-2xl font-bold text-slate-800">
      Recent Reports
    </h2>

    <Link
      href="/client/reports"
      className="inline-flex items-center gap-2 px-5 py-2.5 border-2 border-red-800 text-red-800 bg-white text-sm font-bold rounded-xl shadow-sm hover:bg-red-800 hover:text-white transition-all duration-300"
    >
      View All Reports →
    </Link>

  </div>

  {/* Mobile View */}
  <div className="block md:hidden space-y-4">

    {reportList.slice(0, 5).map((report: any) => (
      <div
        key={report.id}
        className="border rounded-xl p-4 shadow-sm bg-slate-50"
      >
        <p>
          <strong>Date:</strong> {report.reportDate}
        </p>

        <p className="mt-2">
          <strong>Time:</strong> {report.reportTime}
        </p>

        <p className="mt-2">
          <strong>Status:</strong>

          <span
            className={`ml-2 px-2 py-1 rounded-full text-xs font-semibold ${
              report.status === "NORMAL"
                ? "bg-green-100 text-green-700"
                : report.status === "OBSERVATION"
                ? "bg-yellow-100 text-yellow-700"
                : "bg-red-100 text-red-700"
            }`}
          >
            {report.status}
          </span>
        </p>

        <p className="mt-2">
          <strong>Priority:</strong> {report.priority}
        </p>
      </div>
    ))}

  </div>

  {/* Desktop View */}
  <div className="hidden md:block overflow-x-auto">

    <table className="w-full min-w-[700px]">

      <thead>
        <tr className="bg-red-900 text-white">
          <th className="p-3 text-left">Date</th>
          <th className="p-3 text-left">Time</th>
          <th className="p-3 text-left">Status</th>
          <th className="p-3 text-left">Priority</th>
        </tr>
      </thead>

      <tbody>

        {reportList.slice(0, 5).map((report: any) => (

          <tr
            key={report.id}
            className="border-b hover:bg-slate-50 transition"
          >
            <td className="p-3">{report.reportDate}</td>

            <td className="p-3">{report.reportTime}</td>

            <td className="p-3">
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  report.status === "NORMAL"
                    ? "bg-green-100 text-green-700" 
                    : report.status === "OBSERVATION"
                    ? "bg-yellow-100 text-yellow-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {report.status}
              </span>
            </td>

            <td className="p-3">{report.priority}</td>

          </tr>

        ))}

      </tbody>

    </table>

  </div>

</div>
    </ClientLayout>
    
  );
}