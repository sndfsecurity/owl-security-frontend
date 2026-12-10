"use client";
import { Suspense } from "react";

import dynamic from "next/dynamic";

// import NotesViewer from "@/components/NotesViewer";

const NotesViewer = dynamic(
  () => import("@/components/NotesViewer"),
  { ssr: false }
);

import {
  getReportMessages,
  sendReportMessage,
  getReportMessageStatus,
  type ReportMessage,
  type ReportMessageStatus,
} from "@/services/reportMessageService";


const PdfViewer = dynamic(
  () => import("@/components/PdfViewer"),
  { ssr: false }
);

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ClientLayout from "@/components/layout/ClientLayout";

import {
  getClientByUserId,
} from "@/services/clientService";

import {
  getSubmittedReportsByClientId,
  getSubmittedReportsByDateRange,
  downloadImage,
} from "@/services/reportService";

import { FiDownload } from "react-icons/fi";


 function  ReportsContent() {

  const [client, setClient] = useState<any>(null);

  const [reports, setReports] = useState<any[]>([]);

  const [reportMessageStatuses, setReportMessageStatuses] = useState<
    Record<number, ReportMessageStatus>
  >({});

  const [isFilterMode, setIsFilterMode] = useState(false);

  const [page, setPage] = useState(0);

  const [totalPages, setTotalPages] = useState(0);

  const [selectedImages, setSelectedImages] =
  useState<string[]>([]);

  const [currentImageIndex, setCurrentImageIndex] =
  useState(0);

  const [selectedViewVideos, setSelectedViewVideos] = useState<string[]>([]);
  const [currentVideoIndex, setCurrentVideoIndex] = useState(0);

 const [fromDate, setFromDate] = useState("");

 const [toDate, setToDate] = useState("");

const [selectedNote, setSelectedNote] =
useState<string | null>(null);

const [selectedPdf, setSelectedPdf] = useState<string | null>(null);


const [conversationReport, setConversationReport] =
  useState<any>(null);

const [messages, setMessages] =
  useState<ReportMessage[]>([]);

const [newMessage, setNewMessage] = useState("");

const [messagesLoading, setMessagesLoading] =
  useState(false);

const [messageSending, setMessageSending] =
  useState(false);

const [messageError, setMessageError] = useState("");


const searchParams = useSearchParams();

const handledNotificationRef = useRef<string | null>(null);

const getPlainText = (html: string) =>
  html.replace(/<[^>]*>/g, "").trim();

const statusFilter =
  searchParams.get("status");


useEffect(() => {
  const loadData = async () => {
    try {
      const userId = Number(localStorage.getItem("userId"));

      const clientData = await getClientByUserId(userId);
      setClient(clientData);

      const reportData = isFilterMode
        ? await getSubmittedReportsByDateRange(
            fromDate,
            toDate,
            clientData.id,
            page,
            5
          )
        : await getSubmittedReportsByClientId(
            clientData.id,
            page,
            5
          );

      setReports(reportData.content || []);
      setTotalPages(reportData.totalPages || 0);
    } catch (error) {
      console.error(error);
    }
  };

  loadData();
}, [page, isFilterMode]);



useEffect(() => {
  let cancelled = false;

  const loadMessageStatuses = async () => {
    if (reports.length === 0) {
      setReportMessageStatuses({});
      return;
    }

    try {
      const statusEntries = await Promise.all(
        reports.map(async (report) => {
          const status = await getReportMessageStatus(report.id);

          return [report.id, status] as const;
        })
      );

      if (!cancelled) {
        setReportMessageStatuses((previous) => ({
          ...previous,
          ...Object.fromEntries(statusEntries),
        }));
      }
    } catch (error) {
      console.error("Failed to load report message statuses:", error);
    }
  };

  loadMessageStatuses();

  return () => {
    cancelled = true;
  };
}, [reports]);


 const reportList = useMemo(() => {

  const list = Array.isArray(reports)
    ? reports
    : [];

  if (!statusFilter) {
    return list;
  }

  return list.filter(
    (report) => report.status === statusFilter
  );

}, [reports, statusFilter]);
  

const handleSearch = async () => {
  if (!fromDate || !toDate) {
    alert("Please select both dates");
    return;
  }

  if (!client?.id) {
    console.error("Client information not loaded");
    return;
  }

  try {
    const data = await getSubmittedReportsByDateRange(
      fromDate,
      toDate,
      client.id,
      0,
      5
    );

    setIsFilterMode(true);
    setPage(0);
    setReports(data.content || []);
    setTotalPages(data.totalPages || 0);
  } catch (error) {
    console.error(error);
  }
};
 

const handleClear = async () => {
  setFromDate("");
  setToDate("");
  setIsFilterMode(false);
  setPage(0);

  if (!client?.id) return;

  try {
    const reportData = await getSubmittedReportsByClientId(
      client.id,
      0,
      5
    );

    setReports(reportData.content || []);
    setTotalPages(reportData.totalPages || 0);
  } catch (error) {
    console.error(error);
  }
};

const handleDownloadImage = async () => {

if (selectedImages.length === 0) return;

  try {

    const response = await fetch(
        selectedImages[currentImageIndex]
      );
    const blob = await response.blob();

    const url = window.URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = "report-image.jpg";

    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);

    window.URL.revokeObjectURL(url);

  } catch (error) {

    console.error(error);

    alert("Failed to download image");

  }

};


  
const handleOpenConversation = async (report: any) => {
  setConversationReport(report);
  setMessages([]);
  setNewMessage("");
  setMessageError("");
  setMessagesLoading(true);

  try {
    const data = await getReportMessages(report.id);
    setMessages(data);

    // Refresh status after messages are marked as read.
    const status = await getReportMessageStatus(report.id);

    setReportMessageStatuses((previous) => ({
      ...previous,
      [report.id]: status,
    }));
  } catch (error) {
    console.error("Failed to load report conversation:", error);
    setMessageError("Unable to load messages. Please try again.");
  } finally {
    setMessagesLoading(false);
  }
};


useEffect(() => {
  if (!client?.id) return;

  const reportIdParam = searchParams.get("reportId");
  if (!reportIdParam) return;

  const reportId = Number(reportIdParam);

  if (!Number.isInteger(reportId) || reportId <= 0) return;

  const notificationKey = `${client.id}-${reportId}`;

  if (handledNotificationRef.current === notificationKey) return;

  let cancelled = false;

  const findReportAndOpenConversation = async () => {
    try {
      // Search all pages until the notification's report is found.
      const firstPage = await getSubmittedReportsByClientId(
        client.id,
        0,
        5
      );

      const pagesToSearch = firstPage.totalPages || 0;
      let matchingReport: any = null;
      let matchingPage = 0;
      let matchingPageData: any = firstPage;

      for (let currentPage = 0; currentPage < pagesToSearch; currentPage++) {
        if (cancelled) return;

        const pageData =
          currentPage === 0
            ? firstPage
            : await getSubmittedReportsByClientId(
                client.id,
                currentPage,
                5
              );

        const foundReport = (pageData.content || []).find(
          (report: any) => Number(report.id) === reportId
        );

        if (foundReport) {
          matchingReport = foundReport;
          matchingPage = currentPage;
          matchingPageData = pageData;
          break;
        }
      }

      if (cancelled) return;

      if (!matchingReport) {
        console.error(
          "Notification report was not found:",
          reportId
        );
        return;
      }

      // Load the page containing the requested report.
      handledNotificationRef.current = notificationKey;

      setIsFilterMode(false);
      setFromDate("");
      setToDate("");
      setPage(matchingPage);
      setReports(matchingPageData.content || []);
      setTotalPages(matchingPageData.totalPages || 0);

      // Open the matching conversation automatically.
      setConversationReport(matchingReport);
      setMessages([]);
      setNewMessage("");
      setMessageError("");
      setMessagesLoading(true);

      try {
        const messageData = await getReportMessages(reportId);

        if (cancelled) return;

        setMessages(messageData);

        const status = await getReportMessageStatus(reportId);

        if (cancelled) return;

        setReportMessageStatuses((previous) => ({
          ...previous,
          [reportId]: status,
        }));
      } catch (error) {
        if (cancelled) return;

        console.error(
          "Failed to open notification conversation:",
          error
        );

        setMessageError(
          "Unable to load messages. Please try again."
        );
      } finally {
        if (!cancelled) {
          setMessagesLoading(false);
        }
      }
    } catch (error) {
      if (!cancelled) {
        console.error(
          "Failed to find notification report:",
          error
        );
      }
    }
  };

  findReportAndOpenConversation();

  return () => {
    cancelled = true;
  };
}, [client?.id, searchParams]);



const handleSendMessage = async () => {
  const message = newMessage.trim();

  if (!message || !conversationReport || messageSending) {
    return;
  }

  if (message.length > 5000) {
    setMessageError("Message cannot exceed 5000 characters.");
    return;
  }

  setMessageSending(true);
  setMessageError("");

  try {
    const savedMessage = await sendReportMessage(
      conversationReport.id,
      message
    );

    setMessages((previous) => [...previous, savedMessage]);
    setNewMessage("");
  } catch (error) {
    console.error("Failed to send message:", error);
    setMessageError(
      error instanceof Error
        ? error.message
        : "Unable to send message. Please try again."
    );
  } finally {
    setMessageSending(false);
  }
};


const sanitizeNotesHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.querySelectorAll(
    "script, style, iframe, object, embed, form"
  ).forEach((element) => element.remove());

  doc.body.querySelectorAll("*").forEach((element) => {
    Array.from(element.attributes).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();

      if (
        name.startsWith("on") ||
        (
          ["href", "src", "xlink:href"].includes(name) &&
          (
            value.startsWith("javascript:") ||
            value.startsWith("data:")
          )
        )
      ) {
        element.removeAttribute(attribute.name);
      }
    });
  });

  return doc.body.innerHTML;
};

const truncateNotesHtml = (
  html: string,
  maxLength: number
): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  let count = 0;
  let finished = false;

  const walk = (node: Node): void => {
    if (finished) {
      node.parentNode?.removeChild(node);
      return;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || "";
      const remaining = maxLength - count;

      if (text.length > remaining) {
        node.textContent = text.slice(0, remaining);
        count = maxLength;
        finished = true;
      } else {
        count += text.length;
        if (count >= maxLength) finished = true;
      }

      return;
    }

    for (const child of Array.from(node.childNodes)) {
      if (finished) {
        child.parentNode?.removeChild(child);
      } else {
        walk(child);
      }
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
};



  return (

     <ClientLayout>

      <h1 className="text-3xl font-bold mb-6 mt-5">
        My Reports
      </h1>

      {/* Client Information Card */}
<div
  className="
    bg-white
    rounded-3xl
    border-2 border-blue-100
    shadow-[0_12px_35px_rgba(59,130,246,0.08)]
    overflow-hidden
    mb-6
  ">
  {/* Header */}
  <div
    className="
      bg-gradient-to-r
      from-white
      via-slate-50
      to-white
      px-6
      py-5
      border-b-2
      border-blue-100">

    <h2 className="text-slate-800 text-2xl font-bold">
      Client Information
    </h2>

    <p className="text-slate-500 text-sm mt-1">
      Company Profile
    </p>
  </div>

  {/* Content */}
  <div className="p-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

      {/* Company Card */}
      <div
        className="
          relative
          bg-white
          border-2
          border-blue-100
          rounded-2xl
          p-5
          shadow-[0_4px_15px_rgba(59,130,246,0.08)]
          hover:shadow-[0_12px_30px_rgba(59,130,246,0.15)]
          hover:-translate-y-1
          transition-all
          duration-300">

        <div className="absolute top-0 left-0 h-full w-1.5 bg-blue-500 rounded-l-2xl"></div>

        <p className="text-xs uppercase font-bold tracking-wider text-blue-600">
          Company
        </p>

        <h3 className="text-2xl font-bold text-slate-900 mt-3 break-words">
          {client?.companyName || "-"}
        </h3>
      </div>

      {/* Contact Person Card */}
      <div
        className="
          relative
          bg-white
          border-2
          border-emerald-100
          rounded-2xl
          p-5
          shadow-[0_4px_15px_rgba(16,185,129,0.08)]
          hover:shadow-[0_12px_30px_rgba(16,185,129,0.15)]
          hover:-translate-y-1
          transition-all
          duration-300">

        <div className="absolute top-0 left-0 h-full w-1.5 bg-emerald-500 rounded-l-2xl"></div>

        <p className="text-xs uppercase font-bold tracking-wider text-emerald-600">
          Contact Person
        </p>

        <h3 className="text-2xl font-bold text-slate-900 mt-3 break-words">
          {client?.contactPerson || "-"}
        </h3>
      </div>

    </div>
  </div>
</div>

<div className="bg-white p-4 rounded-xl shadow mb-4 flex flex-wrap gap-3">

  <div className="relative">
    <input
      type="date"
      value={fromDate}
      onChange={(e) => setFromDate(e.target.value)}
      className={`border p-2 rounded ${
        !fromDate ? "date-empty" : ""
      }`}
    />

    {!fromDate && (
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 pointer-events-none">
        dd-mm-yyyy
      </span>
    )}
  </div>

  <div className="relative">
    <input
      type="date"
      value={toDate}
      onChange={(e) => setToDate(e.target.value)}
      className={`border p-2 rounded ${
        !toDate ? "date-empty" : ""
      }`}
    />

    {!toDate && (
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 pointer-events-none">
        dd-mm-yyyy
      </span>
    )}
  </div>

  <button
    onClick={handleSearch}
    className="bg-blue-600 text-white px-4 py-2 rounded"
  >
    Search
  </button>

  <button
    onClick={handleClear}
    className="bg-gray-500 text-white px-4 py-2 rounded"
  >
    Clear
  </button>

</div>



{/* Desktop Table */}

<div className="hidden md:block w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">

  <table className="w-full min-w-[850px] table-fixed">

<thead>

<tr className="bg-red-900 text-white">
        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Date  
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Time
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Shop Name
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Status
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Priority
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Notes
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Attachment
        </th>

        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide">
          Reply
        </th>

      </tr>

    </thead>

    <tbody>

{reportList.map((report:any) =>( 

<tr
  key={report.id}
  className="border-b hover:bg-slate-50">

  <td className="p-3">
    {report.reportDate}
  </td>

  <td className="p-3">
    {report.reportTime}
  </td>

  <td className="p-3 text-sm font-semibold text-indigo-700 break-words">
  {report.shopName || "N/A"}
  </td>

  <td className="p-3">
    {report.status}
  </td>

  <td className="p-3">
    {report.priority}
  </td>

  
  
<td className="p-3">
  {report.notes ? (
    <>
      <div className="break-words text-sm text-slate-600">
        <div
          className="report-notes-preview"
          dangerouslySetInnerHTML={{
            __html: sanitizeNotesHtml(
              getPlainText(report.notes).length > 50
                ? truncateNotesHtml(report.notes, 50)
                : report.notes
            ),
          }}
        />
      </div>

      {getPlainText(report.notes).length > 50 && (
        <button
          type="button"
          onClick={() => setSelectedNote(report.notes)}
          className="mt-1 text-xs font-semibold text-green-700 hover:text-green-800"
        >
          Read More
        </button>
      )}
    </>
  ) : (
    <span>No Notes</span>
  )}

  {report.pdfUrl && (
    <button
      type="button"
      onClick={() => setSelectedPdf(report.pdfUrl)}
      className="mt-1 block text-xs font-semibold text-red-600 hover:text-red-700"
    >
      📄 View PDF
    </button>
  )}
</td>

<td className="p-3 align-middle">
  <div className="flex w-full items-center justify-center gap-2">
    {report.imageUrls?.length > 0 && (
      <button
        type="button"
        onClick={() => {
          setSelectedImages(report.imageUrls);
          setCurrentImageIndex(0);
        }}
        className="shrink-0 whitespace-nowrap rounded-md bg-blue-600 px-2 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
      >
        Image ({report.imageUrls.length})
      </button>
    )}

    {(report.videoUrls?.length > 0 || report.videoUrl) && (
      <button
        type="button"
        onClick={() => {
          const videos = report.videoUrls?.length
            ? report.videoUrls
            : [report.videoUrl];

          setSelectedViewVideos(videos);
          setCurrentVideoIndex(0);
        }}
        className="shrink-0 whitespace-nowrap rounded-md bg-purple-600 px-2 py-1.5 text-xs font-semibold text-white transition hover:bg-purple-700"
      >
        Video ({report.videoUrls?.length || 1})
      </button>
    )}

    {!report.imageUrls?.length &&
      !report.videoUrls?.length &&
      !report.videoUrl &&
      !report.pdfUrl && (
        <span className="text-xs text-slate-400">N/A</span>
      )}
  </div>
</td>

<td className="p-3">
  {(() => {
    const messageStatus = reportMessageStatuses[report.id];
    const totalMessages = messageStatus?.totalMessages ?? 0;
    const unreadMessages = messageStatus?.unreadMessages ?? 0;

    const buttonLabel =
      unreadMessages > 0
        ? `Unread (${unreadMessages})`
        : totalMessages > 0
          ? `Chat (${totalMessages})`
          : "Reply";

    const buttonClass =
      unreadMessages > 0
        ? "bg-amber-500 hover:bg-amber-600"
        : totalMessages > 0
          ? "bg-green-600 hover:bg-green-700"
          : "bg-blue-600 hover:bg-blue-700";

    return (
      <button
        type="button"
        onClick={() => handleOpenConversation(report)}
        className={`rounded-lg px-3 py-2 text-xs font-semibold text-white transition ${buttonClass}`}
      >
        {buttonLabel}
      </button>
    );
  })()}
</td>

</tr>

      ))}

    </tbody>

  </table>

</div>

{/* Mobile Cards */}

<div className="md:hidden space-y-4">
  {reportList.map((report: any) => {
    const messageStatus = reportMessageStatuses[report.id];
    const totalMessages = messageStatus?.totalMessages ?? 0;
    const unreadMessages = messageStatus?.unreadMessages ?? 0;

    const buttonLabel =
      unreadMessages > 0
        ? `Unread (${unreadMessages})`
        : totalMessages > 0
          ? `Chat (${totalMessages})`
          : "Reply";

    const buttonClass =
      unreadMessages > 0
        ? "bg-amber-500 hover:bg-amber-600"
        : totalMessages > 0
          ? "bg-green-600 hover:bg-green-700"
          : "bg-blue-600 hover:bg-blue-700";

    const hasImages = report.imageUrls?.length > 0;
    const hasVideos =
      report.videoUrls?.length > 0 || Boolean(report.videoUrl);

    return (
      <div
        key={report.id}
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-blue-800 to-indigo-700 px-4 py-3 text-white">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wider text-blue-100">
              Report Date
            </p>
            <p className="mt-0.5 text-sm font-bold">
              {report.reportDate}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-[10px] font-medium uppercase tracking-wider text-blue-100">
              Time
            </p>
            <p className="mt-0.5 text-sm font-semibold">
              {report.reportTime}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 p-4">

        {/* Shop Name */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3">
            <p className="text-xs font-medium text-slate-500">
              Shop Name
            </p>
            <p className="mt-1 text-sm font-semibold text-indigo-700 break-words">
              {report.shopName || "N/A"}
            </p>
          </div>

          {/* Status and Priority */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="mb-2 text-xs font-medium text-slate-500">
                Status
              </p>

              <span
                className={`inline-flex max-w-full rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  report.status === "NORMAL"
                    ? "bg-green-100 text-green-700"
                    : report.status === "OBSERVATION"
                      ? "bg-yellow-100 text-yellow-700"
                      : "bg-red-100 text-red-700"
                }`}
              >
                {report.status}
              </span>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="mb-2 text-xs font-medium text-slate-500">
                Priority
              </p>

              <span
                className={`inline-flex max-w-full rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  report.priority === "HIGH"
                    ? "bg-red-100 text-red-700"
                    : report.priority === "MEDIUM"
                      ? "bg-yellow-100 text-yellow-700"
                      : "bg-green-100 text-green-700"
                }`}
              >
                {report.priority}
              </span>
            </div>
          </div>

          {/* Notes Section - Existing content preserved */}
              
         <div className="bg-slate-50 rounded-xl p-3">
            <p className="text-xs text-gray-500 mb-1">
              Notes
            </p>

            {report.notes ? (
              <>
                <div className="text-sm text-gray-700 break-words">
                  <div
                    className="report-notes-preview"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeNotesHtml(
                        getPlainText(report.notes).length > 100
                          ? truncateNotesHtml(report.notes, 100)
                          : report.notes
                      ),
                    }}
                  />
                </div>

                {getPlainText(report.notes).length > 100 && (
                  <button
                    type="button"
                    onClick={() => setSelectedNote(report.notes)}
                    className="mt-3 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl text-sm font-semibold shadow-md transition-all duration-200"
                  >
                    Read More
                  </button>
                )}
              </>
            ) : (
              <p className="text-sm text-gray-700 break-words">
                No Notes
              </p>
            )}

            {report.pdfUrl && (
              <button
                type="button"
                onClick={() => setSelectedPdf(report.pdfUrl)}
                className="mt-2 px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white text-xs font-semibold rounded-lg transition-all"
              >
                📄 View PDF
              </button>
            )}
          </div>

          {/* Attachments */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {hasImages && (
              <button
                type="button"
                onClick={() => {
                  setSelectedImages(report.imageUrls);
                  setCurrentImageIndex(0);
                }}
                className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 active:scale-95"
              >
                Image ({report.imageUrls.length})
              </button>
            )}

            {hasVideos && (
              <button
                type="button"
                onClick={() => {
                  const videos = report.videoUrls?.length
                    ? report.videoUrls
                    : [report.videoUrl];

                  setSelectedViewVideos(videos);
                  setCurrentVideoIndex(0);
                }}
                className="shrink-0 whitespace-nowrap rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-purple-700 active:scale-95"
              >
                Video ({report.videoUrls?.length || 1})
              </button>
            )}

            {!hasImages &&
              !hasVideos &&
              !report.pdfUrl && (
                <span className="text-xs text-slate-400">
                  N/A
                </span>
              )}
          </div>

          {/* Conversation Button */}
          <div className="flex justify-center border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => handleOpenConversation(report)}
              className={`inline-flex min-w-[120px] max-w-full items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:shadow active:scale-95 ${buttonClass}`}
            >
              {buttonLabel}
            </button>
          </div>
        </div>
      </div>
    );
  })}
</div>


{/* pagination............. */}

<div className="flex justify-center items-center gap-4 mt-6">

  <button
    disabled={page === 0}
    onClick={() => setPage(page - 1)}
    className="bg-gray-600 text-white px-4 py-2 rounded disabled:opacity-50">
    Previous
  </button>

  <span className="font-medium">
    Page {page + 1} of {totalPages}
  </span>

  <button
    disabled={page >= totalPages - 1}
    onClick={() => setPage(page + 1)}
    className="bg-blue-600 text-white px-4 py-2 rounded disabled:opacity-50">
    Next
  </button>

</div>

{selectedImages.length > 0 && (

  <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">

    <div className="bg-white rounded-2xl p-4 w-full max-w-5xl">

      {/* Header */}
      <div className="flex justify-between items-center mb-4">

        <h3 className="font-semibold text-lg">
          Image {currentImageIndex + 1} of {selectedImages.length}
        </h3>

        <div className="flex gap-3">

          <button
            onClick={handleDownloadImage}
            className="
              bg-blue-600
              hover:bg-blue-700
              text-white
              p-2
              rounded-lg
              transition
            "
            title="Download Image"
          >
            <FiDownload size={20} />
          </button>

          <button
            onClick={() => {
              setSelectedImages([]);
              setCurrentImageIndex(0);
            }}
            className="bg-red-600 text-white px-4 py-2 rounded-lg"
          >
            Close
          </button>

        </div>

      </div>

      {/* Image */}

      <div className="flex justify-center items-center h-[60vh]">

        <img
          src={selectedImages[currentImageIndex]}
          alt={`Image ${currentImageIndex + 1}`}
          className="
            max-w-full
            max-h-full
            object-contain
            rounded-xl
          "
        />

      </div>

      {/* Footer */}

      {selectedImages.length > 1 && (

        <div className="flex justify-between items-center mt-5">

          <button
            disabled={currentImageIndex === 0}
            onClick={() =>
              setCurrentImageIndex(currentImageIndex - 1)
            }
            className="
              bg-gray-600
              text-white
              px-4
              py-2
              rounded
              disabled:opacity-50
            "
          >
            Previous
          </button>

          <div className="flex gap-2">

            {selectedImages.map((_, index) => (

              <button
                key={index}
                onClick={() =>
                  setCurrentImageIndex(index)
                }
                className={`w-3 h-3 rounded-full ${
                  index === currentImageIndex
                    ? "bg-blue-600"
                    : "bg-gray-300"
                }`}
              />

            ))}

          </div>

          <button
            disabled={
              currentImageIndex ===
              selectedImages.length - 1
            }
            onClick={() =>
              setCurrentImageIndex(currentImageIndex + 1)
            }
            className="
              bg-blue-600
              text-white
              px-4
              py-2
              rounded
              disabled:opacity-50
            "
          >
            Next
          </button>

        </div>

      )}

    </div>

  </div>

)}


{/* Video Viewer Modal */}
{selectedViewVideos.length > 0 && (
  <div className="fixed inset-x-0 bottom-0 top-[96px] z-[9999] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5">
    <div className="flex max-h-[calc(100dvh-120px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      {/* Modal Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
        <h2 className="text-lg font-bold text-slate-800">
          Video {currentVideoIndex + 1} of {selectedViewVideos.length}
        </h2>

        <button
          type="button"
          onClick={() => {
            setSelectedViewVideos([]);
            setCurrentVideoIndex(0);
          }}
          className="flex shrink-0 items-center justify-center rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600"
        >
          Close
        </button>
      </div>

      {/* Video */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black p-2 sm:p-4">
        <video
          key={selectedViewVideos[currentVideoIndex]}
          controls
          autoPlay
          playsInline
          className="block h-auto max-h-[calc(100dvh-220px)] w-auto max-w-full rounded-lg object-contain"
        >
          <source src={selectedViewVideos[currentVideoIndex]} />
        </video>
      </div>

      {/* Navigation */}
      <div className="flex justify-center gap-4 border-t p-4">
        <button
          disabled={currentVideoIndex === 0}
          onClick={() => setCurrentVideoIndex(currentVideoIndex - 1)}
          className="px-5 py-2 bg-slate-600 hover:bg-slate-700 text-white font-semibold rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
        >
          ← Previous
        </button>

        <button
          disabled={currentVideoIndex === selectedViewVideos.length - 1}
          onClick={() => setCurrentVideoIndex(currentVideoIndex + 1)}
          className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
        >
          Next →
        </button>
      </div>
    </div>
  </div>
)}


{selectedNote && (
  <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">

    <div className="bg-white rounded-xl w-full max-w-2xl p-6">

      <div className="flex justify-between items-center mb-4">

        <h2 className="text-xl font-bold">
          Report Notes
        </h2>

        <button
          onClick={() =>
            setSelectedNote(null)
          }
          className="bg-red-600 text-white px-4 py-2 rounded"
        >
          Close
        </button>

      </div>

      <div className="max-h-[60vh] overflow-y-auto">
        <NotesViewer content={selectedNote} />
      </div>

    </div>

  </div>
)}


{/* PDF Viewer Modal */}

{selectedPdf && (
  <PdfViewer
    pdfUrl={selectedPdf}
    onClose={() => setSelectedPdf(null)}
  />
)}



{conversationReport && (
  <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-3 sm:p-5">
    <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          
    <div className="flex items-center justify-between gap-3 border-b p-4">
      <div>
        <h2 className="text-lg font-bold text-slate-800">
          Report Conversation
        </h2>
        <p className="text-sm text-slate-500">
          {client?.companyName || "Client"}
        </p>
      </div>

      <button
        type="button"
        onClick={() => {
          setConversationReport(null);
          setMessages([]);
          setNewMessage("");
          setMessageError("");
        }}
        className="shrink-0 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700"
      >
        Close
      </button>
    </div>

    
<div className="grid grid-cols-2 gap-3 border-b bg-white p-4 sm:grid-cols-4">
  <div className="rounded-lg bg-slate-50 p-3">
    <p className="text-xs font-medium text-slate-500">Date</p>
    <p className="mt-1 text-sm font-semibold text-slate-800">
      {conversationReport.reportDate || "—"}
    </p>
  </div>

  <div className="rounded-lg bg-slate-50 p-3">
    <p className="text-xs font-medium text-slate-500">Time</p>
    <p className="mt-1 text-sm font-semibold text-slate-800">
      {conversationReport.reportTime || "—"}
    </p>
  </div>

    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500">Status</p>
      <p className="mt-1 text-sm font-semibold text-slate-800">
        {conversationReport.status || "—"}
      </p>
    </div>

    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500">Priority</p>
      <p className="mt-1 text-sm font-semibold text-slate-800">
        {conversationReport.priority || "—"}
      </p>
    </div>
  </div>



      <div className="min-h-[200px] flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
        {messagesLoading ? (
          <p className="text-center text-slate-500">
            Loading messages...
          </p>
        ) : messages.length === 0 ? (
          <p className="text-center text-slate-500">
            No messages yet. Send the first message to start the conversation.
          </p>
        ) : (
          messages.map((item) => {
            const isClient = item.senderRole === "CLIENT";

            return (
              <div
                key={item.id}
                className={`flex ${
                  isClient ? "justify-start" : "justify-end"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                    isClient
                      ? "bg-white text-slate-800 border border-slate-200"
                      : "bg-indigo-600 text-white"
                  }`}
                >
                  <p className="mb-1 text-xs font-bold opacity-75">
                    {isClient ? "Client" : "Admin"}
                  </p>

                  <p className="whitespace-pre-wrap break-words text-sm">
                    {item.message}
                  </p>

                  <p className="mt-2 text-right text-[10px] opacity-70">
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleString()
                      : ""}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t bg-white p-4">
        {messageError && (
          <p className="mb-2 text-sm text-red-600">
            {messageError}
          </p>
        )}

        <textarea
          value={newMessage}
          onChange={(event) => setNewMessage(event.target.value)}
          maxLength={5000}
          rows={3}
          placeholder="Type your message..."
          className="w-full resize-y rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />

        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {newMessage.length}/5000
          </span>

          <button
            type="button"
            onClick={handleSendMessage}
            disabled={
              messagesLoading ||
              messageSending ||
              !newMessage.trim()
            }
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {messageSending ? "Sending..." : "Send Message"}
          </button>
        </div>
      </div>
    </div>
  </div>
)}



</ClientLayout>
  );
}   // <-- THIS MUST EXIST

export default function ClientReportsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ReportsContent />
    </Suspense>
  );
}