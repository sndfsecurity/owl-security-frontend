// app/clients/[id]/reports/page.tsx
"use client";

import NotesViewer from "@/components/NotesViewer";
import { useEffect, useState, useRef } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { FiDownload } from "react-icons/fi";
import { getClientById } from "@/services/clientService";
import TypingLanguageSelector from "@/components/TypingLanguageSelector";
import type { TypingLanguage } from "@/lib/transliteration";

import DailySecurityReportBuilder, {
  DailySecurityReportBuilderRef,
  SHOP_NAME_OPTIONS,
} from "@/components/DailySecurityReportBuilder";

import {
  uploadImages,
  uploadVideos,
} from "@/services/uploadService";

import {
  createReport,
  getReportsByClientId,
  deleteReport,
  createDraft,
  getDraftsByClientId,
  updateDraftWithPdf,
  submitDraft,
  updateDraft,
  getSubmittedReportsByClientId,
} from "@/services/reportService";

import {
  getReportMessages,
  sendReportMessage,
  getReportMessageStatus,
  type ReportMessage,
  type ReportMessageStatus,
} from "@/services/reportMessageService";

import dynamic from "next/dynamic";

const PdfViewer = dynamic(
  () => import("@/components/PdfViewer"),
  { ssr: false }
);

const PdfPreview = dynamic(
  () => import("@/components/PdfPreview"),
  { ssr: false }
);

const NotesEditor = dynamic(
  () => import("@/components/NotesEditor"),
  { ssr: false }
);

const getPlainText = (html: string) =>
  html.replace(/<[^>]*>/g, "").trim();


const sanitizeNotesHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.querySelectorAll(
    "script, style, iframe, object, embed, form"
  ).forEach((element) => element.remove());

  doc.body.querySelectorAll("*").forEach((element) => {
    [...element.attributes].forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();

      if (
        name.startsWith("on") ||
        ((name === "href" || name === "src") &&
          value.startsWith("javascript:"))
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

  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || "";
      const remaining = maxLength - count;

      if (text.length > remaining) {
        node.textContent = text.slice(0, remaining);
        count = maxLength;
        return true;
      }

      count += text.length;
      return count >= maxLength;
    }

    for (const child of Array.from(node.childNodes)) {
      if (walk(child)) {
        let next = child.nextSibling;

        while (next) {
          const current = next;
          next = next.nextSibling;
          current.remove();
        }

        return true;
      }
    }

    return false;
  };

  walk(doc.body);
  return doc.body.innerHTML;
};

export default function ClientReportsPage() {
const router = useRouter();
const params = useParams();
const searchParams = useSearchParams();
const pendingNotificationReportId = useRef<number | null>(null);
const handledNotificationRef = useRef<string | null>(null);
const [reportShopName, setReportShopName] = useState("");
const [reportShopNameCustom, setReportShopNameCustom] = useState("");

  const clientId = Number(params.id);
  const [showForm, setShowForm] = useState(false);
  const [client, setClient] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [selectedImages, setSelectedImages] = useState<File[]>([]);

const [draftReports, setDraftReports] = useState<any[]>([]);
const [activeDraftId, setActiveDraftId] = useState<number | null>(null);
const [initialDraftData, setInitialDraftData] = useState<string | null>(null);
const [isSavingDraft, setIsSavingDraft] = useState(false);

const [autoSaveStatus, setAutoSaveStatus] = useState<
  "idle" | "saving" | "saved" | "error"
>("idle");

const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
const autoSaveInProgressRef = useRef(false);
const autoSavePendingRef = useRef(false);
const builderDraftDataRef = useRef<string>("");
const activeResumeFieldRef = useRef<string | null>(null);
const isRestoringDraftRef = useRef(false);
const activeDraftIdRef = useRef<number | null>(null);

const [draftImageUrls, setDraftImageUrls] = useState<string[]>([]);
const [draftVideoUrls, setDraftVideoUrls] = useState<string[]>([]);
const [draftPdfUrl, setDraftPdfUrl] = useState<string | null>(null);

  const [selectedVideos, setSelectedVideos] = useState<File[]>([]);

  const [selectedViewVideos, setSelectedViewVideos] = useState<string[]>([]);
  const [currentVideoIndex, setCurrentVideoIndex] = useState(0);

  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const dailyReportBuilderRef = useRef<DailySecurityReportBuilderRef>(null);

  const [selectedViewPdf, setSelectedViewPdf] = useState<string | null>(null);

  const imageGalleryRef = useRef<HTMLInputElement>(null);
  const imageCameraRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoGalleryRef = useRef<HTMLInputElement>(null);
  const videoCameraRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const [showImageOptions, setShowImageOptions] = useState(false);
  const [showVideoOptions, setShowVideoOptions] = useState(false);
  const [selectedViewImages, setSelectedViewImages] = useState<string[]>([]);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [selectedViewVideo, setSelectedViewVideo] = useState<string | null>(null);
  const [selectedNotes, setSelectedNotes] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [removeAudio, setRemoveAudio] = useState(false);

// Report Conversation States
const [conversationReport, setConversationReport] = useState<any | null>(null);
const [messages, setMessages] = useState<ReportMessage[]>([]);
const [newMessage, setNewMessage] = useState("");
const [messagesLoading, setMessagesLoading] = useState(false);
const [messageSending, setMessageSending] = useState(false);
const [messageError, setMessageError] = useState("");
const [reportMessageStatuses, setReportMessageStatuses] = useState<
  Record<number, ReportMessageStatus>
>({});

const [typingLanguage, setTypingLanguage] = useState<TypingLanguage>("en");

  const [reportData, setReportData] = useState({
    reportDate: "",
    reportTime: "",
    status: "NORMAL",
    priority: "LOW",
    notes: "",
  });

  const loadClient = async () => {
    try {
      const data = await getClientById(clientId);
      setClient(data);
    } catch (error) {
      console.error(error);
    }
  };

 const loadReports = async (currentPage = page) => {
  try {
    const data = await getSubmittedReportsByClientId(
      clientId,
      currentPage,
      5
    );

    setReports(data.content);
    setTotalPages(data.totalPages);

    await loadReportMessageStatuses(data.content);
  } catch (error) {
    console.error(error);
  }
};


  const loadReportMessageStatuses = async (reportList: any[]) => {
  const results = await Promise.all(
    reportList.map(async (report) => {
      try {
        const status = await getReportMessageStatus(Number(report.id));

        return [Number(report.id), status] as const;
      } catch (error) {
        console.error(
          `Failed to load message status for report ${report.id}:`,
          error
        );

        return [Number(report.id), null] as const;
      }
    })
  );

  setReportMessageStatuses((previous) => ({
    ...previous,
    ...Object.fromEntries(
      results.filter((entry) => entry[1] !== null)
    ),
  }));
};

  const loadDrafts = async () => {
  try {
    const data = await getDraftsByClientId(clientId);
    setDraftReports(Array.isArray(data) ? data : []);
  } catch (error) {
    console.error("Failed to load drafts:", error);
  }
};
 
const handleContinueDraft = (draft: any) => {
  activeResumeFieldRef.current = null;
  setActiveDraftId(draft.id);
  activeDraftIdRef.current = draft.id;

  setInitialDraftData(
    draft.draftData || null
  );

  const savedShopName = draft.shopName || "";

  if (SHOP_NAME_OPTIONS.includes(savedShopName)) {
    setReportShopName(savedShopName);
    setReportShopNameCustom("");
  } else if (savedShopName) {
    setReportShopName("Manual Entry");
    setReportShopNameCustom(savedShopName);
  } else {
    setReportShopName("");
    setReportShopNameCustom("");
  }

  setReportData({
    reportDate: draft.reportDate || "",
    reportTime: draft.reportTime || "",
    status: draft.status || "NORMAL",
    priority: draft.priority || "LOW",
    notes: draft.notes || "",
  });

  const savedImages = Array.isArray(draft.imageUrls)
    ? draft.imageUrls
    : [];

  const savedVideos = Array.isArray(draft.videoUrls)
    ? draft.videoUrls
    : draft.videoUrl
      ? [draft.videoUrl]
      : [];

  const savedPdfUrl =
      typeof draft.pdfUrl === "string" && draft.pdfUrl.trim()
        ? draft.pdfUrl
        : null;

  setDraftImageUrls(savedImages);
  setDraftVideoUrls(savedVideos);
  setDraftPdfUrl(savedPdfUrl);

  setSelectedImages([]);
  clearSelectedVideos();

  setSelectedPdf(null);

  if (pdfInputRef.current) {
    pdfInputRef.current.value = "";
  }

  setShowForm(true);
};

const scheduleAutoSave = () => {
  if (!showForm || isRestoringDraftRef.current) return;

  if (autoSaveTimerRef.current) {
    clearTimeout(autoSaveTimerRef.current);
  }

  autoSaveTimerRef.current = setTimeout(() => {
    void runAutoSave();
  }, 2000);
};

const handleBuilderDraftDataChange = (draftData: string) => {
  try {
    const parsedData = JSON.parse(draftData);

    const existingResumePosition = parsedData.resumePosition || {};

    const updatedDraftData = {
      ...parsedData,
      resumePosition: {
        ...existingResumePosition,
        fieldId:
          activeResumeFieldRef.current ??
          existingResumePosition.fieldId ??
          null,
      },
    };

    builderDraftDataRef.current = JSON.stringify(updatedDraftData);
  } catch (error) {
    console.error("Failed to update draft resume position:", error);
    builderDraftDataRef.current = draftData;
  }

  scheduleAutoSave();
};


const runAutoSave = async () => {
  if (!showForm || isRestoringDraftRef.current) return;

  if (autoSaveInProgressRef.current) {
    autoSavePendingRef.current = true;
    return;
  }

 const builderData = builderDraftDataRef.current;
if (!builderData) return;

let parsedBuilderData: any;

try {
  parsedBuilderData = JSON.parse(builderData);

  if (activeResumeFieldRef.current) {
    parsedBuilderData.resumePosition = {
      ...parsedBuilderData.resumePosition,
      fieldId: activeResumeFieldRef.current,
    };
  }
} catch {
  return;
}

const updatedBuilderData = JSON.stringify(parsedBuilderData);

  const hasContent =
    Boolean(parsedBuilderData.shopName?.trim()) ||
    Boolean(parsedBuilderData.reportDate) ||
    Boolean(parsedBuilderData.savedPreviewHtml) ||
    Boolean(parsedBuilderData.incidents?.some(
      (item: any) =>
        item.time?.trim() ||
        item.branch?.trim() ||
        item.details?.trim() ||
        item.status?.trim()
    )) ||
    Boolean(parsedBuilderData.vehicleRows?.some(
      (item: any) =>
        item.vehicleType ||
        item.customVehicleType ||
        item.inside ||
        item.outside
    )) ||
    Boolean(reportData.notes?.trim()) ||
    Boolean(selectedPdf) ||
    Boolean(draftPdfUrl) ||
    selectedImages.length > 0 ||
    selectedVideos.length > 0 ||
    draftImageUrls.length > 0 ||
    draftVideoUrls.length > 0;

  if (!hasContent) return;

  autoSaveInProgressRef.current = true;
  setAutoSaveStatus("saving");

  try {
    let newImageUrls: string[] = [];
    let newVideoUrls: string[] = [];

    if (selectedImages.length > 0) {
      newImageUrls = await uploadImages(selectedImages);
    }

    if (selectedVideos.length > 0) {
      newVideoUrls = await uploadVideos(
        selectedVideos,
        removeAudio
      );
    }

    const allImageUrls = [
      ...draftImageUrls,
      ...newImageUrls,
    ];

    const allVideoUrls = [
      ...draftVideoUrls,
      ...newVideoUrls,
    ];

    const payload = {
      clientId: Number(clientId),
      shopName:
      reportShopName === "Manual Entry"
      ? reportShopNameCustom.trim()
    : reportShopName,
      reportDate:
        parsedBuilderData.reportDate ||
        reportData.reportDate ||
        "",
      reportTime: reportData.reportTime || "",
      status: reportData.status,
      priority: reportData.priority,
      notes: reportData.notes,
      imageUrls: allImageUrls,
      videoUrls: allVideoUrls,
      videoUrl: allVideoUrls[0] || "",
      reportLifecycle: "DRAFT",
      draftData: updatedBuilderData,
    };

    let savedDraft;

const currentDraftId = activeDraftIdRef.current ?? activeDraftId;

if (currentDraftId) {
      savedDraft = await updateDraftWithPdf(
        currentDraftId,
        payload,
        selectedPdf
      );
    } else {
      savedDraft = await createDraft(
        payload,
        selectedPdf
      );

      setActiveDraftId(savedDraft.id);
      activeDraftIdRef.current = savedDraft.id;
    }

    setDraftImageUrls(
      Array.isArray(savedDraft.imageUrls)
        ? savedDraft.imageUrls
        : allImageUrls
    );

    setDraftVideoUrls(
      Array.isArray(savedDraft.videoUrls)
        ? savedDraft.videoUrls
        : allVideoUrls
    );

    if (savedDraft.pdfUrl) {
      setDraftPdfUrl(savedDraft.pdfUrl);
    }

    setSelectedImages([]);
    clearSelectedVideos();
    setSelectedPdf(null);

    if (pdfInputRef.current) {
      pdfInputRef.current.value = "";
    }

    await loadDrafts();
    setAutoSaveStatus("saved");
  } catch (error) {
    console.error("Auto-save failed:", error);
    setAutoSaveStatus("error");
  } finally {
    autoSaveInProgressRef.current = false;

    if (autoSavePendingRef.current) {
      autoSavePendingRef.current = false;

      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }

      autoSaveTimerRef.current = setTimeout(() => {
        void runAutoSave();
      }, 500);
    }
  }
};


const handleSaveDraft = async () => {
  if (isSavingDraft) return;

  const draftData =
    dailyReportBuilderRef.current?.getDraftData();

  if (!draftData) {
    alert(
      "Unable to read the report data. Please try again."
    );
    return;
  }


  let builderData: any;

try {
  builderData = JSON.parse(draftData);

  if (activeResumeFieldRef.current) {
    builderData.resumePosition = {
      ...builderData.resumePosition,
      fieldId: activeResumeFieldRef.current,
    };
  }
} catch (error) {
  console.error("Invalid draft data:", error);
  alert("Unable to save the draft. Please try again.");
  return;
}

const updatedDraftData = JSON.stringify(builderData);

  const hasDailyReportContent =
    Boolean(builderData.shopName?.trim()) ||
    Boolean(builderData.reportDate) ||
    (Array.isArray(builderData.incidents) &&
      builderData.incidents.some(
        (item: any) =>
          item.time?.trim() ||
          item.branch?.trim() ||
          item.details?.trim() ||
          item.status?.trim()
      ));

  const hasOtherReportContent =
    Boolean(reportData.notes?.trim()) ||
    Boolean(selectedPdf) ||
    Boolean(draftPdfUrl) ||
    selectedImages.length > 0 ||
    selectedVideos.length > 0 ||
    draftImageUrls.length > 0 ||
    draftVideoUrls.length > 0;

  if (!hasDailyReportContent && !hasOtherReportContent) {
    alert(
      "Please add a report note, PDF, image, video, or create a Daily Security Report before saving the draft."
    );
    return;
  }

  setIsSavingDraft(true);

  try {
    let newImageUrls: string[] = [];
    let newVideoUrls: string[] = [];

    if (selectedImages.length > 0) {
      newImageUrls = await uploadImages(selectedImages);
    }

    if (selectedVideos.length > 0) {
      newVideoUrls = await uploadVideos(
        selectedVideos,
        removeAudio
      );
    }

    const allImageUrls = [
      ...draftImageUrls,
      ...newImageUrls,
    ];

    const allVideoUrls = [
      ...draftVideoUrls,
      ...newVideoUrls,
    ];

    const payload = {
      clientId: clientId,
      shopName:
      reportShopName === "Manual Entry"
      ? reportShopNameCustom.trim()
    : reportShopName,
      reportDate: builderData.reportDate || "",
      reportTime: reportData.reportTime || "",
      status: reportData.status,
      priority: reportData.priority,
      notes: reportData.notes,
      imageUrls: allImageUrls,
      videoUrls: allVideoUrls,
      videoUrl: allVideoUrls[0] || "",
      reportLifecycle: "DRAFT",
      draftData: updatedDraftData,
    };

    let savedDraft;

    if (activeDraftId) {
    
      savedDraft = await updateDraftWithPdf(
        activeDraftId,
        payload,
        selectedPdf
      );
    } else {
    
      savedDraft = await createDraft(
        payload,
        selectedPdf
      );
    }

    setActiveDraftId(savedDraft.id);

    setDraftImageUrls(
      Array.isArray(savedDraft.imageUrls)
        ? savedDraft.imageUrls
        : allImageUrls
    );

    setDraftVideoUrls(
      Array.isArray(savedDraft.videoUrls)
        ? savedDraft.videoUrls
        : allVideoUrls
    );

    setDraftPdfUrl(
      typeof savedDraft.pdfUrl === "string"
        && savedDraft.pdfUrl.trim()
        ? savedDraft.pdfUrl
        : draftPdfUrl
    );

    setSelectedImages([]);

    clearSelectedVideos();

    await loadDrafts();

    alert("Draft saved successfully.");

    setShowForm(false);
    
  } 
  
  catch (error) {
    console.error("Failed to save draft:", error);
    alert("Failed to save draft.");
  } finally {
    setIsSavingDraft(false);
  }
};

  const clearSelectedVideos = () => {
  setSelectedVideos([]);
  setRemoveAudio(false);

  if (videoGalleryRef.current) {
    videoGalleryRef.current.value = "";
  }

  if (videoCameraRef.current) {
    videoCameraRef.current.value = "";
  }
};


const handleSubmit = async () => {
  if (isSubmitting) return;

  setIsSubmitting(true);

  try {
    let newImageUrls: string[] = [];
    let newVideoUrls: string[] = [];
    if (selectedImages.length > 0) {
      newImageUrls = await uploadImages(selectedImages);
    }

    if (selectedVideos.length > 0) {
      newVideoUrls = await uploadVideos(
        selectedVideos,
        removeAudio
      );
    }
    const finalImageUrls = activeDraftId
      ? [
          ...draftImageUrls,
          ...newImageUrls,
        ]
      : newImageUrls;

    const finalVideoUrls = activeDraftId
      ? [
          ...draftVideoUrls,
          ...newVideoUrls,
        ]
      : newVideoUrls;

    const payload = {
      clientId: clientId,
      shopName:
      reportShopName === "Manual Entry"
      ? reportShopNameCustom.trim()
    : reportShopName,
      reportDate: "",
      reportTime: "",
      status: reportData.status,
      priority: reportData.priority,
      notes: reportData.notes,
      imageUrls: finalImageUrls,
      videoUrls: finalVideoUrls,
      videoUrl: finalVideoUrls[0] || "",
      reportLifecycle: "SUBMITTED",
      draftData: "",
    };

    if (activeDraftId) {
      await submitDraft(
        activeDraftId,
        payload,
        selectedPdf
      );
    } else {
      await createReport(
        payload,
        selectedPdf
      );
    }

    alert("Report Saved Successfully");
    setSelectedImages([]);

    clearSelectedVideos();

    setSelectedPdf(null);

    if (pdfInputRef.current) {
      pdfInputRef.current.value = "";
    }

    setActiveDraftId(null);
    setInitialDraftData(null);

    setReportShopName("");
    setReportShopNameCustom("");

    setDraftImageUrls([]);
    setDraftVideoUrls([]);
    setDraftPdfUrl(null);

    setReportData({
      reportDate: "",
      reportTime: "",
      status: "NORMAL",
      priority: "LOW",
      notes: "",
    });

    setShowForm(false);
    await loadReports();
    await loadDrafts();
  } catch (error) {
    console.error(error);
    alert("Failed to save report");
  } finally {
    setIsSubmitting(false);
  }
};

  
  const handleDeleteReport = async (reportId: number) => {
    const confirmDelete = window.confirm("Are you sure you want to delete this report?");
    if (!confirmDelete) return;

    try {
      await deleteReport(reportId);
      loadReports(page);
    } catch (error) {
      console.error(error);
      alert("Failed to delete report");
    }
  };

  useEffect(() => {
    loadClient();
  }, [clientId]);

  useEffect(() => {
    loadReports(page);
  }, [clientId, page]);

  useEffect(() => {
  loadDrafts();
}, [clientId]);

// convesration .....

useEffect(() => {
  const reportIdParam = searchParams.get("reportId");
  const shouldOpenConversation =
    searchParams.get("openConversation") === "true";

  if (!reportIdParam || !shouldOpenConversation || !clientId) {
    return;
  }

  const reportId = Number(reportIdParam);

  if (!Number.isFinite(reportId) || reportId <= 0) {
    return;
  }

  const notificationKey = `${clientId}-${reportId}`;

  if (handledNotificationRef.current === notificationKey) {
    return;
  }

  handledNotificationRef.current = notificationKey;

  let cancelled = false;

  const findReportPage = async () => {
    try {
      const firstPage = await getSubmittedReportsByClientId(
        clientId,
        0,
        5
      );

      let foundPage = -1;
      let foundReport: any = null;

      if (firstPage.content?.some(
        (report: any) => Number(report.id) === reportId
      )) {
        foundPage = 0;
        foundReport = firstPage.content.find(
          (report: any) => Number(report.id) === reportId
        );
      }

      for (
        let currentPage = 1;
        !foundReport && currentPage < firstPage.totalPages;
        currentPage++
      ) {
        const data = await getSubmittedReportsByClientId(
          clientId,
          currentPage,
          5
        );

        const matchingReport = data.content?.find(
          (report: any) => Number(report.id) === reportId
        );

        if (matchingReport) {
          foundPage = currentPage;
          foundReport = matchingReport;
        }
      }

      if (cancelled) return;

      if (!foundReport) {
        handledNotificationRef.current = null;
        console.error("Notification report not found:", reportId);
        return;
      }

      pendingNotificationReportId.current = reportId;
      setPage(foundPage);
    } catch (error) {
      handledNotificationRef.current = null;
      console.error("Failed to locate notification report:", error);
    }
  };

  findReportPage();

  return () => {
    cancelled = true;
  };
}, [clientId, searchParams]);


useEffect(() => {
  const reportId = pendingNotificationReportId.current;

  if (reportId === null) return;

  const matchingReport = reports.find(
    (report: any) => Number(report.id) === reportId
  );

  if (!matchingReport) return;

  pendingNotificationReportId.current = null;

  handleOpenConversation(matchingReport);
}, [reports]);


  const handleDownloadImage = async () => {
    if (!selectedViewImages) return;

    try {
      const response = await fetch(selectedViewImages[currentImageIndex]);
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
      alert("Download failed");
    }
  };

 
  const handleStartNewReport = () => {
  activeResumeFieldRef.current = null;

  setActiveDraftId(null);
  setInitialDraftData(null);

  setReportShopName("");
  setReportShopNameCustom("");

  activeDraftIdRef.current = null;
  setDraftImageUrls([]);
  setDraftVideoUrls([]);
  setDraftPdfUrl(null);

  setSelectedImages([]);
  clearSelectedVideos();

  setSelectedPdf(null);

  if (pdfInputRef.current) {
    pdfInputRef.current.value = "";
  }

  setReportData({
    reportDate: "",
    reportTime: "",
    status: "NORMAL",
    priority: "LOW",
    notes: "",
  });

  setShowForm(true);
};


// Open report conversation

  const handleOpenConversation = async (report: any) => {
    setConversationReport(report);
    setMessages([]);
    setNewMessage("");
    setMessageError("");
    setMessagesLoading(true);

    try {
      const data = await getReportMessages(report.id);
      setMessages(data);

      const status = await getReportMessageStatus(Number(report.id));

      setReportMessageStatuses((previous) => ({
        ...previous,
        [Number(report.id)]: status,
      }));
    } catch (error) {
      console.error("Failed to load report conversation:", error);
      setMessageError("Unable to load messages. Please try again.");
    } finally {
      setMessagesLoading(false);
    }
  };

// Send Admin reply
const handleSendMessage = async () => {
  if (!conversationReport || !newMessage.trim() || messageSending) {
    return;
  }

  // Backend requires a Client message before an Admin can reply.
  const clientHasMessaged = messages.some(
    (message) => message.senderRole === "CLIENT"
  );

  if (!clientHasMessaged) {
    setMessageError("The client must send the first message.");
    return;
  }

  setMessageSending(true);
  setMessageError("");

  try {
    const savedMessage = await sendReportMessage(
      conversationReport.id,
      newMessage.trim()
    );

    setMessages((previous) => [...previous, savedMessage]);
    setNewMessage("");
  } catch (error) {
    console.error("Failed to send Admin reply:", error);
    setMessageError("Unable to send reply. Please try again.");
  } finally {
    setMessageSending(false);
  }

};

const handleFormFocusCapture = (
  event: React.FocusEvent<HTMLDivElement>
) => {
  const target = event.target as HTMLElement;
  const fieldId = target.dataset.resumeId;

  if (!fieldId) return;

  activeResumeFieldRef.current = fieldId;

  try {
    if (builderDraftDataRef.current) {
      const parsedData = JSON.parse(builderDraftDataRef.current);

      parsedData.resumePosition = {
        ...parsedData.resumePosition,
        fieldId,
      };

      builderDraftDataRef.current = JSON.stringify(parsedData);
    }
  } catch (error) {
    console.error("Failed to update active resume field:", error);
  }

  scheduleAutoSave();
};

  return (

    <DashboardLayout>
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 py-4 sm:py-6 md:py-8">
        {/* Hidden Inputs */}
        
        <input
          ref={imageGalleryRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files || []);

            setSelectedImages((prev) => {
              const updated = [...prev, ...files];

              if (updated.length > 5) {
                alert("Maximum 5 images allowed");
                return prev;
              }

              return updated;
            });

            if (files.length > 0) {
              scheduleAutoSave();
            }

            e.target.value = "";
          }}
        />
     
        <input
          ref={imageCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files || []);

            setSelectedImages((prev) => {
              const updated = [...prev, ...files];

              if (updated.length > 5) {
                alert("Maximum 5 images allowed");
                return prev;
              }

              return updated;
            });

            if (files.length > 0) {
              scheduleAutoSave();
            }

            e.target.value = "";
          }}
        />

       <input
            ref={videoGalleryRef}
            type="file"
            accept="video/*"
            multiple
            hidden
           
            onChange={(e) => {
              const files = Array.from(e.target.files || []);

              setSelectedVideos((prev) => {
                const remaining = 5 - prev.length;
                return [...prev, ...files.slice(0, remaining)];
              });

              if (files.length > 0) {
                scheduleAutoSave();
              }

              e.target.value = "";
            }}

          />

         <input
                ref={videoCameraRef}
                type="file"
                accept="video/*"
                capture="environment"
                hidden
               
              onChange={(e) => {
                const files = Array.from(e.target.files || []);

                setSelectedVideos((prev) => {
                  const remaining = 5 - prev.length;

                  if (files.length > remaining) {
                    alert("Maximum 5 videos allowed");
                  }

                  return [...prev, ...files.slice(0, remaining)];
                });

                if (files.length > 0) {
                  scheduleAutoSave();
                }

                e.target.value = "";
              }}

              />

        <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              hidden          
            onChange={(e) => {
              const file = e.target.files?.[0] || null;

              if (file && file.size > 10 * 1024 * 1024) {
                alert("PDF size must not exceed 10 MB");
                e.target.value = "";
                return;
              }

              setSelectedPdf(file);

              if (file) {
                scheduleAutoSave();
              }

              e.target.value = "";
            }}

            />

      {/* Header */}

        
{/* Header */}

    <div className="mb-6 sm:mb-8">

      {/* Back Button */}
      <button
        type="button"
        onClick={() => router.push("/clients")}
       className="mb-4 inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 shadow-sm transition-colors hover:bg-blue-100 hover:border-blue-300 active:scale-95"
      >
        <span aria-hidden="true">←</span>
        Back to Clients
      </button>

      {/* Existing Header Content */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">

        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-800">
            {client?.companyName || "Client"} Reports
          </h1>

          <p className="text-sm text-slate-500 mt-1">
            Manage and monitor client reports
          </p>
        </div>

        <button
          onClick={() => {
            if (showForm) {
              setShowForm(false);
            } else {
              handleStartNewReport();
            }
          }}
          className={`
            px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl font-semibold text-sm sm:text-base
            transition-all duration-300 shadow-lg hover:shadow-xl active:scale-95
            ${showForm
              ? 'bg-red-500 hover:bg-red-600 text-white'
              : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white'
            }
          `}
        >
          {showForm ? '✕ Close Form' : '+ Create Report'}
        </button>

      </div>
    </div>


        {/* Create Report Form */}
        {showForm && (
          <div className="mb-6 sm:mb-8 animate-slideDown"
            onFocusCapture={handleFormFocusCapture}>

                <div className="sticky top-0 z-40 mb-4 flex items-center justify-between rounded-lg border border-blue-200 bg-white p-3 shadow-sm">
                  <span className="text-sm font-semibold text-slate-700">
                    Typing Language
                  </span>

                  <TypingLanguageSelector
                    language={typingLanguage}
                    onChange={setTypingLanguage}
                  />
                </div>

            <div className="bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
              <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-blue-600 to-indigo-600">
                <h2 className="text-white font-bold text-lg sm:text-xl">
                  Create New Report
                </h2>
                <p className="text-blue-100 text-sm">Fill in the report details below</p>
              </div>

              <div className="p-4 sm:p-6">

                <div className="mb-5">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                      Report Notes
                    </label>            
                    <NotesEditor
                      value={reportData.notes}
                      typingLanguage={typingLanguage}
                      onChange={(value) => {
                        setReportData((prev) => ({
                          ...prev,
                          notes: value,
                        }));

                        scheduleAutoSave();
                      }}
                    />

                  </div>
                  
                   
              {/* Shop Name + Report Status + Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 mb-5">

                {/* Shop Name - First */}
                <div className="w-full min-w-0">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                    Shop Name
                  </label>

                  <select
                    data-resume-id="parent-shop-name"
                    value={reportShopName}
                    onChange={(e) => {
                      setReportShopName(e.target.value);
                      setReportShopNameCustom("");
                      scheduleAutoSave();
                    }}
                    className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 bg-white"
                  >
                    <option value="">Select Shop Name</option>

                    {SHOP_NAME_OPTIONS.map((shop) => (
                      <option key={shop} value={shop}>
                        {shop}
                      </option>
                    ))}
                  </select>

                  {reportShopName === "Manual Entry" && (
                    <input
                      type="text"
                      data-resume-id="parent-custom-shop-name"
                      value={reportShopNameCustom}
                      onChange={(e) => {
                        setReportShopNameCustom(e.target.value);
                        scheduleAutoSave();
                      }}
                      placeholder="Enter shop name"
                      className="w-full mt-2 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  )}
                </div>

                {/* Report Status - Second */}
                <div className="w-full min-w-0">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                    Report Status
                  </label>

                  <select
                    data-resume-id="parent-report-status"
                    value={reportData.status}
                    onChange={(e) => {
                      const value = e.target.value;

                      setReportData((prev) => ({
                        ...prev,
                        status: value,
                      }));

                      scheduleAutoSave();
                    }}
                    className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 bg-white"
                  >
                    <option value="NORMAL">NORMAL</option>
                    <option value="OBSERVATION">OBSERVATION</option>
                    <option value="INCIDENT">INCIDENT</option>
                  </select>
                </div>

                {/* Priority - Third */}
                <div className="w-full min-w-0">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                    Priority
                  </label>

                  <select
                    data-resume-id="parent-report-priority"
                    value={reportData.priority}
                    onChange={(e) => {
                      const value = e.target.value;

                      setReportData((prev) => ({
                        ...prev,
                        priority: value,
                      }));

                      scheduleAutoSave();
                    }}
                    className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 bg-white"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                  </select>
                </div>

              </div>


                
                <div className="mt-4">

                    <div className="mt-3">
                      <p className="text-xs text-slate-500 mb-2">
                        Or attach a formatted report (PDF, maximum 10 MB)
                      </p>

                      {draftPdfUrl && !selectedPdf && (
                        <div className="mb-3 border border-blue-200 rounded-xl p-3 bg-blue-50/50">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-lg bg-red-100 flex items-center justify-center text-red-600 text-xl">
                              📄
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-700">
                                Saved Draft PDF
                              </p>
                              <p className="text-xs text-slate-500">
                                Previously attached PDF
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedViewPdf(draftPdfUrl)}
                              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                            >
                              View PDF
                            </button>
                          </div>
                        </div>
                      )}

                      {!selectedPdf ? (
                        <button
                          type="button"
                          data-resume-id="parent-report-pdf"
                          onClick={() => pdfInputRef.current?.click()}
                          className="w-full sm:w-auto flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl px-5 py-3 text-sm font-semibold text-slate-700 hover:border-blue-500 hover:bg-blue-50 transition-all"
                        >
                          <span className="text-red-600 text-lg">📄</span>
                          Upload PDF
                        </button>
                      ) : (
                        <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-lg bg-red-100 flex items-center justify-center text-red-600 text-xl">
                              📄
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-700 break-all">
                                {selectedPdf.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {(selectedPdf.size / (1024 * 1024)).toFixed(2)} MB
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPdf(null);
                                if (pdfInputRef.current) {
                                  pdfInputRef.current.value = "";
                                }
                              }}
                              title="Remove PDF"
                              aria-label="Remove selected PDF"
                              className="w-8 h-8 shrink-0 rounded-full bg-red-600 hover:bg-red-700 text-white font-bold flex items-center justify-center"
                            >
                              ✕
                            </button>
                          </div>

                         <PdfPreview file={selectedPdf} />

                          <button
                            type="button"
                            data-resume-id="parent-report-pdf"
                            onClick={() => pdfInputRef.current?.click()}
                            className="mt-3 text-sm font-semibold text-blue-600 hover:text-blue-700"
                          >
                            Choose another PDF
                          </button>
                        </div>
                        
                      )}
                    </div>

                {/* Daily Security Report */}
                <DailySecurityReportBuilder
                    ref={dailyReportBuilderRef}
                    initialDraftData={initialDraftData}
                    onDraftDataChange={handleBuilderDraftDataChange}
                    typingLanguage={typingLanguage}
                    onAttachPdf={(file) => {

                        if (file.size > 10 * 1024 * 1024) {
                          alert("PDF size must not exceed 10 MB");
                          return;
                        }

                        setSelectedPdf(file);

                        if (pdfInputRef.current) {
                          pdfInputRef.current.value = "";
                        }
                      }}
                    />

                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  {/* Image Upload - Desktop */}
                  <div className="hidden md:block">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                      📷 Report Image
                    </label>
                    <input
                      type="file"
                      data-resume-id="parent-report-images"
                      ref={imageInputRef}
                      accept="image/*"
                      multiple

                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);

                        setSelectedImages((prev) => {
                          const remaining =
                            5 - draftImageUrls.length - prev.length;

                          if (remaining <= 0) {
                            alert("Maximum 5 images allowed");
                            return prev;
                          }

                          if (files.length > remaining) {
                            alert("Maximum 5 images allowed");
                          }

                          return [
                            ...prev,
                            ...files.slice(0, remaining),
                          ];
                        });
                      }}

                      className="w-full border border-slate-300 rounded-xl p-3 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Image Upload - Mobile */}
                  <div className="md:hidden">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                      📷 Report Image
                    </label>

                   <button
                        type="button"
                        data-resume-id="parent-report-images"
                        onClick={() => setShowImageOptions(true)}
                        disabled={
                          draftImageUrls.length + selectedImages.length >= 5
                        }
                        className="w-full border border-slate-300 rounded-xl p-3 bg-white text-left hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Upload Image
                      </button>

                  </div>

              
    {/* Saved Draft Images */}

      {draftImageUrls.length > 0 && (
        <div className="flex gap-3 mt-3 flex-wrap col-span-2">
          <div className="w-full">
            <p className="text-xs font-semibold text-slate-600 mb-2">
              Saved Draft Images ({draftImageUrls.length})
            </p>
          </div>

            {draftImageUrls.map((imageUrl, index) => (
              <div
                key={`${imageUrl}-${index}`}
                className="relative"
              >
                <img
                  src={imageUrl}
                  alt={`Saved draft ${index + 1}`}
                  className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-lg border-2 border-blue-200"
                />

          <button
            type="button"
            onClick={() => {
              setDraftImageUrls((prev) =>
                prev.filter((_, i) => i !== index)
              );
            }}
            aria-label={`Remove saved image ${index + 1}`}
            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-bold flex items-center justify-center shadow-md"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )}

                  {/* Image Preview */}

                  {selectedImages.length > 0 && (
                    <div className="flex gap-3 mt-3 flex-wrap col-span-2">
                      {selectedImages.map((image, index) => (
                        <div key={index} className="relative">
                          <img
                            src={URL.createObjectURL(image)}
                            alt="preview"
                            className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-lg border-2 border-slate-200"
                          />
                          <button
                            type="button"
                             
                            onClick={() => {
                              setSelectedImages((prev) => prev.filter((_, i) => i !== index));

                              if (imageInputRef.current) {
                                imageInputRef.current.value = "";
                              }
                            }}

                            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-bold flex items-center justify-center shadow-md"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                 {/* Video Upload - Desktop */}
                  <div className="hidden md:block">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                      🎥 Report Videos (Max 5)
                    </label>

                    <input
                        ref={videoInputRef}
                        type="file"
                        data-resume-id="parent-report-videos"
                        accept="video/*"
                        multiple

                        onChange={(e) => {
                            const files = Array.from(e.target.files || []);

                            setSelectedVideos((prev) => {
                              const remaining =
                                5 - draftVideoUrls.length - prev.length;

                              if (remaining <= 0) {
                                alert("Maximum 5 videos allowed");
                                return prev;
                              }

                              if (files.length > remaining) {
                                alert("Maximum 5 videos allowed");
                              }

                              return [
                                ...prev,
                                ...files.slice(0, remaining),
                              ];
                            });

                            e.target.value = "";
                          }}
                          disabled={
                            draftVideoUrls.length + selectedVideos.length >= 5
                          }

                        className="w-full border border-slate-300 rounded-xl p-3 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                      />

                  </div>

                  {/* Video Upload - Mobile */}
                  <div className="md:hidden">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
                      🎥 Report Videos (Max 5)
                    </label>

                   <button
                      type="button"
                      onClick={() => setShowVideoOptions(true)}
                      data-resume-id="parent-report-videos"
                      disabled={
                        draftVideoUrls.length + selectedVideos.length >= 5
                      }
                      className="w-full border border-slate-300 rounded-xl p-3 bg-white text-left hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Upload Videos ({draftVideoUrls.length + selectedVideos.length}/5)
                    </button>

                  </div>

              
              {/* Saved Draft Videos */}

              {draftVideoUrls.length > 0 && (
                <div className="col-span-2 mt-3 w-full min-w-0">
                  <p className="text-xs font-semibold text-slate-600 mb-2">
                    Saved Draft Videos ({draftVideoUrls.length})
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {draftVideoUrls.map((videoUrl, index) => (
                      <div
                        key={`${videoUrl}-${index}`}
                        className="relative min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-white p-2 shadow-sm"
                      >
                        <p className="mb-2 pr-7 text-xs font-medium text-slate-700 truncate">
                          Saved Video {index + 1}
                        </p>

                        <video
                          controls
                          playsInline
                          preload="metadata"
                          className="block h-24 w-full rounded-lg bg-black object-contain sm:h-28"
                          src={videoUrl}
                        />

                        <button
                          type="button"
                          onClick={() => {
                            setDraftVideoUrls((prev) =>
                              prev.filter((_, i) => i !== index)
                            );
                          }}
                          aria-label={`Remove saved video ${index + 1}`}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white shadow-md transition-colors hover:bg-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Video Preview */}

              {selectedVideos.length > 0 && (
                <div className="col-span-2 mt-3 w-full min-w-0">
                  {/* Video Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {selectedVideos.map((video, index) => (
                      <div
                        key={`${video.name}-${video.size}-${index}`}
                        className="relative min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                      >
                        {/* Video Name */}
                        <p className="mb-2 truncate pr-5 text-xs font-medium text-slate-700">
                          Video {index + 1}: {video.name}
                        </p>

                        {/* Compact Video Preview */}
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          className="block h-24 w-full rounded-lg bg-black object-contain sm:h-28"
                          src={URL.createObjectURL(video)}
                        />

                        {/* Remove Video Button */}
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedVideos((prev) =>
                              prev.filter((_, i) => i !== index)
                            )
                          }
                          aria-label={`Remove video ${index + 1}`}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white shadow-md transition-colors hover:bg-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Video Count */}
                  <p className="mt-3 text-sm text-slate-600">
                    {selectedVideos.length}/5 videos selected
                  </p>

                  {/* Remove Audio Checkbox */}
                  <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={removeAudio}
                      onChange={(e) => setRemoveAudio(e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-blue-600"
                    />
                    <span>Remove Audio from all videos</span>
                  </label>
                </div>
              )} 
                          
                </div>

                <div className="mt-6 flex flex-col sm:flex-row gap-3 sm:gap-4">

                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={isSavingDraft || isSubmitting}
                      className="px-6 py-3 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all duration-200 active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      {isSavingDraft
                        ? "⏳ Saving Draft..."
                        : "📝 Save Draft"}
                    </button>

                    <button
                      onClick={handleSubmit}
                      disabled={isSubmitting || isSavingDraft}
                      className="px-6 py-3 bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all duration-200 active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      {isSubmitting ? "⏳ Submitting..." : "💾 Save Report"}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="px-6 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-xl transition-all duration-200"
                    >
                      Cancel
                    </button>

                  </div>
              

              </div>
            </div>
          </div>
        )}

{/* Draft Reports */}

<div className="mb-6 sm:mb-8">
  <div className="bg-white rounded-2xl shadow-xl border border-amber-100 overflow-hidden">
    <div className="px-4 sm:px-6 py-4 border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800">
            Draft Reports
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Continue unfinished reports from any device
          </p>
        </div>

        <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-semibold">
          {draftReports.length} Draft
          {draftReports.length === 1 ? "" : "s"}
        </span>
      </div>
    </div>

    {draftReports.length === 0 ? (
      <div className="p-6 text-center">
        <p className="text-sm text-slate-500">
          No draft reports available.
        </p>
      </div>
    ) : (
      <div className="divide-y divide-slate-100">
        {draftReports.map((draft: any) => (
          <div
            key={draft.id}
            className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-slate-800">
                  {draft.reportDate || "Daily Security Report"}
                </h3>

                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-semibold">
                  DRAFT
                </span>
              </div>

              <p className="mt-1 text-xs text-slate-500">
                Last saved:{" "}
                {draft.updatedAt
                  ? new Date(draft.updatedAt).toLocaleString("en-IN")
                  : "N/A"}
              </p>

              {draft.shopName && (
                <p className="mt-2 text-sm font-semibold text-indigo-700">
                  Shop Name: {draft.shopName}
                </p>
              )}

              {draft.status && (
                <p className="mt-1 text-xs text-slate-500">
                  Status: {draft.status}
                </p>
              )}
            </div>

            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleContinueDraft(draft)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-all active:scale-95"
              >
                Continue
              </button>

              <button
                type="button"
                onClick={() => handleDeleteReport(draft.id)}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white text-sm font-semibold rounded-lg transition-all active:scale-95"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
</div>

        {/* Report History - Desktop Table */}
        <div className="hidden md:block bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-blue-50">
            <h2 className="text-xl font-bold text-slate-800">Report History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-50">
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Date</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Time</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Shop Name</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Status</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Priority</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Notes</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Attachment</th>
                  <th className="p-4 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Action</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report: any, index: number) => (
                  <tr
                    key={report.id}
                    className={`border-b border-slate-100 hover:bg-blue-50/50 transition-colors duration-150 ${
                      index % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'
                    }`}
                  >
                    <td className="p-4 text-sm font-medium text-slate-700">{report.reportDate || "N/A"}</td>
                    <td className="p-4 text-sm text-slate-600">{report.reportTime || "N/A"}</td>
                    <td className="p-4 text-sm font-semibold text-indigo-700">
                        {report.shopName || "N/A"}
                    </td>
                    <td className="p-4">
                      <span className={`
                        px-3 py-1 rounded-full text-xs font-semibold
                        ${report.status === "INCIDENT"
                          ? "bg-red-100 text-red-700"
                          : report.status === "OBSERVATION"
                          ? "bg-yellow-100 text-yellow-700"
                          : "bg-green-100 text-green-700"
                        }
                      `}>
                        {report.status}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`
                        px-3 py-1 rounded-full text-xs font-semibold
                        ${report.priority === "HIGH"
                          ? "bg-red-100 text-red-700"
                          : report.priority === "MEDIUM"
                          ? "bg-yellow-100 text-yellow-700"
                          : "bg-blue-100 text-blue-700"
                        }
                      `}>
                        {report.priority}
                      </span>
                </td>
             
                  <td className="p-4 max-w-[200px]">
                    {report.notes && (
                      <>
                        <div className="break-words text-sm text-slate-600">
                          {getPlainText(report.notes).length > 50 ? (
                            <>
                              <div
                                className="report-notes-preview"
                                dangerouslySetInnerHTML={{
                                  __html: sanitizeNotesHtml(
                                    truncateNotesHtml(report.notes, 50)
                                  ),
                                }}
                              />
                            </>
                          ) : (
                            <div
                              className="report-notes-preview"
                              dangerouslySetInnerHTML={{
                                __html: sanitizeNotesHtml(report.notes),
                              }}
                            />
                          )}
                        </div>

                        {getPlainText(report.notes).length > 50 && (
                          <button
                            onClick={() => setSelectedNotes(report.notes)}
                            className="mt-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                          >
                            Read More
                          </button>
                        )}
                      </>
                    )}

                    {report.pdfUrl && (
                      <button
                        onClick={() => setSelectedViewPdf(report.pdfUrl)}
                        className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-semibold"
                      >
                        📄 View PDF
                      </button>
                    )}
                  </td>


                  <td className="p-4">
                        <div className="flex flex-wrap gap-2">
                          {report.imageUrls && report.imageUrls.length > 0 && (
                            <button
                              onClick={() => {
                                setSelectedViewImages(report.imageUrls);
                                setCurrentImageIndex(0);
                              }}
                              className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold rounded-lg transition-all"
                            >
                              📷 View {report.imageUrls.length > 1 && `(${report.imageUrls.length})`}
                            </button>
                          )}

                          {(report.videoUrls?.length
                            ? report.videoUrls
                            : report.videoUrl
                              ? [report.videoUrl]
                              : []
                          ).length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedViewVideos(
                                  report.videoUrls?.length
                                    ? report.videoUrls
                                    : report.videoUrl
                                      ? [report.videoUrl]
                                      : []
                                );
                                setCurrentVideoIndex(0);
                              }}
                              className="px-3 py-1.5 bg-purple-500 hover:bg-purple-600 text-white text-xs font-semibold rounded-lg transition-all"
                            >
                              ▶ View (
                              {report.videoUrls?.length
                                ? report.videoUrls.length
                                : report.videoUrl
                                  ? 1
                                  : 0}
                              )
                            </button>
                          )}

                          {(!report.imageUrls || report.imageUrls.length === 0) &&
                            (!report.videoUrls || report.videoUrls.length === 0) &&
                            !report.videoUrl && (
                              <span className="text-xs text-slate-400">
                                No Attachment
                              </span>
                            )}
                        </div>
                      </td>


                  <td className="p-4">
                    <div className="flex flex-wrap gap-2">
                      
                    {(() => {
                      const status = reportMessageStatuses[Number(report.id)];
                      const total = status?.totalMessages ?? 0;
                      const unread = status?.unreadMessages ?? 0;

                      const label =
                        total === 0
                          ? "Reply"
                          : unread > 0
                            ? `Unread (${unread})`
                            : `Chat (${total})`;

                      
                        const colorClass =
                          total === 0
                            ? "bg-blue-600 hover:bg-blue-700"
                            : unread > 0
                              ? "bg-amber-500 hover:bg-amber-600"
                              : "bg-green-600 hover:bg-green-700";


                      return (
                        <button
                          type="button"
                          onClick={() => handleOpenConversation(report)}
                          className={`px-3 py-1.5 ${colorClass} text-white text-xs font-semibold rounded-lg transition-all duration-200 active:scale-95`}
                        >
                          {label}
                        </button>
                      );
                    })()}


                      <button
                        type="button"
                        onClick={() => handleDeleteReport(report.id)}
                        className="px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white text-xs font-semibold rounded-lg transition-all duration-200 hover:shadow-md active:scale-95"
                      >
                        Delete
                      </button>
                    </div>
                  </td>


                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Report History - Mobile Cards */}
       
         
{/* Report History - Mobile Cards */}
<div className="mt-6 space-y-4 md:hidden">
  <h2 className="text-xl font-bold text-slate-800">
    Report History
  </h2>

  {reports.map((report: any) => {
    const status = reportMessageStatuses[Number(report.id)];
    const total = status?.totalMessages ?? 0;
    const unread = status?.unreadMessages ?? 0;

    const messageLabel =
      total === 0
        ? "Reply"
        : unread > 0
          ? `Unread (${unread})`
          : `Chat (${total})`;

    const messageColor =
      total === 0
        ? "bg-blue-600 hover:bg-blue-700"
        : unread > 0
          ? "bg-amber-500 hover:bg-amber-600"
          : "bg-green-600 hover:bg-green-700";

    const videos = report.videoUrls?.length
      ? report.videoUrls
      : report.videoUrl
        ? [report.videoUrl]
        : [];

    const hasImages = report.imageUrls?.length > 0;
    const hasVideos = videos.length > 0;

    return (
      <div
        key={report.id}
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-blue-50 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Report Date &amp; Time
            </p>
            <p className="mt-1 break-words text-sm font-bold text-slate-800">
              {report.reportDate || "N/A"}
              <span className="mx-1 text-slate-400">•</span>
              {report.reportTime || "N/A"}
            </p>
          </div>

          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
              report.status === "INCIDENT"
                ? "bg-red-100 text-red-700"
                : report.status === "OBSERVATION"
                  ? "bg-yellow-100 text-yellow-700"
                  : "bg-green-100 text-green-700"
            }`}
          >
            {report.status || "N/A"}
          </span>
        </div>

        {/* Body */}
        <div className="space-y-4 p-4">
          {/* Shop Name */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-500">
              Shop Name
            </span>

            <span className="max-w-[65%] break-words text-right text-sm font-semibold text-indigo-700">
              {report.shopName || "N/A"}
            </span>
          </div>

          {/* Priority */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-500">
              Priority
            </span>

            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                report.priority === "HIGH"
                  ? "bg-red-100 text-red-700"
                  : report.priority === "MEDIUM"
                    ? "bg-yellow-100 text-yellow-700"
                    : "bg-blue-100 text-blue-700"
              }`}
            >
              {report.priority || "N/A"}
            </span>
          </div>

          {/* Notes - Existing functionality preserved */}      
          
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="mb-1 block text-xs font-medium text-slate-400">
              Notes
            </span>

            {report.notes ? (
              <>
                <div className="break-words text-sm text-slate-700">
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
                    onClick={() => setSelectedNotes(report.notes)}
                    className="mt-2 text-xs font-semibold text-blue-600 hover:text-blue-700"
                  >
                    Read More
                  </button>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-700">
                {!report.pdfUrl ? "No Notes" : ""}
              </p>
            )}

            {report.pdfUrl && (
              <button
                type="button"
                onClick={() => setSelectedViewPdf(report.pdfUrl)}
                className="mt-2 flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700"
              >
                📄 View PDF
              </button>
            )}
          </div>


          {/* Attachments */}
          {(hasImages || hasVideos) && (
            <div className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-100 pt-3">
              {hasImages && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedViewImages(report.imageUrls);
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
                    setSelectedViewVideos(videos);
                    setCurrentVideoIndex(0);
                  }}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-purple-700 active:scale-95"
                >
                  Video ({videos.length})
                </button>
              )}
            </div>
          )}

          {/* Actions */}
        
          <div className="flex items-center justify-center gap-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => handleOpenConversation(report)}
              className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold text-white transition active:scale-95 ${messageColor}`}
            >
              {messageLabel}
            </button>

            <button
              type="button"
              onClick={() => handleDeleteReport(report.id)}
              className="inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 active:scale-95"
            >
              Delete
            </button>
          </div>

        </div>
      </div>
    );
  })}
</div>


        {/* Pagination */}
        <div className="flex flex-col sm:flex-row justify-center items-center gap-3 sm:gap-4 mt-6">
          <button
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
            className="px-5 py-2.5 bg-slate-600 hover:bg-slate-700 text-white font-semibold rounded-xl transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-lg active:scale-95"
          >
            ← Previous
          </button>

          <span className="font-semibold text-slate-700 text-sm">
            Page {page + 1} of {totalPages || 1}
          </span>

          <button
            disabled={page >= totalPages - 1}
            onClick={() => setPage(page + 1)}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:shadow-lg active:scale-95"
          >
            Next →
          </button>
        </div>

        {/* Image Viewer Modal */}
        {selectedViewImages.length > 0 && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fadeIn">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl animate-scaleIn">
              <div className="flex justify-between items-center border-b p-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-800">
                    Image {currentImageIndex + 1} of {selectedViewImages.length}
                  </h2>
                  <p className="text-xs text-slate-500">Click download to save</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleDownloadImage}
                    className="p-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-all hover:shadow-md active:scale-95"
                    title="Download Image"
                  >
                    <FiDownload size={20} />
                  </button>
                  <button
                    onClick={() => {
                      setSelectedViewImages([]);
                      setCurrentImageIndex(0);
                    }}
                    className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white font-semibold rounded-lg transition-all hover:shadow-md active:scale-95"
                  >
                    Close
                  </button>
                </div>
              </div>

              <div className="h-[60vh] sm:h-[65vh] flex items-center justify-center bg-slate-50 p-4">
                <img
                  src={selectedViewImages[currentImageIndex]}
                  alt="Report"
                  className="max-w-full max-h-full object-contain rounded-lg"
                />
              </div>

              <div className="flex justify-center gap-4 p-4 border-t">
                <button
                  disabled={currentImageIndex === 0}
                  onClick={() => setCurrentImageIndex(currentImageIndex - 1)}
                  className="px-5 py-2 bg-slate-600 hover:bg-slate-700 text-white font-semibold rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                >
                  ← Previous
                </button>
                <button
                  disabled={currentImageIndex === selectedViewImages.length - 1}
                  onClick={() => setCurrentImageIndex(currentImageIndex + 1)}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
        )}

{/* Video Viewer Modal */}
{selectedViewVideos.length > 0 && (
  <div className="fixed inset-x-0 bottom-0 top-[96px] z-[9999] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5">
    <div className="flex max-h-[calc(100dvh-120px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-scaleIn">

      {/* Modal Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-lg font-bold text-slate-800">
            Video {currentVideoIndex + 1} of {selectedViewVideos.length}
          </h2>
          <p className="text-xs text-slate-500">
            Use Previous and Next to view videos
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedViewVideos([]);
            setCurrentVideoIndex(0);
          }}
          className="flex shrink-0 items-center justify-center rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-red-600 active:scale-95"
        >
          Close
        </button>
      </div>

      {/* Video */}
      <div className="flex h-[60vh] min-h-0 items-center justify-center overflow-hidden bg-black p-2 sm:h-[65vh] sm:p-4">
        <video
          key={selectedViewVideos[currentVideoIndex]}
          controls
          autoPlay
          playsInline
          src={selectedViewVideos[currentVideoIndex]}
          className="block h-auto max-h-full w-auto max-w-full rounded-lg object-contain"
        />
      </div>

      {/* Navigation Buttons */}
            <div className="flex shrink-0 justify-center gap-4 border-t p-4">
              <button
                type="button"
                disabled={currentVideoIndex === 0}
                onClick={() =>
                  setCurrentVideoIndex((prev) => prev - 1)
                }
                className="rounded-lg bg-slate-600 px-5 py-2 font-semibold text-white transition-all hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
              >
                ← Previous
              </button>

              <button
                type="button"
                disabled={currentVideoIndex === selectedViewVideos.length - 1}
                onClick={() =>
                  setCurrentVideoIndex((prev) => prev + 1)
                }
                className="rounded-lg bg-blue-600 px-5 py-2 font-semibold text-white transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}
              
        {/* Notes Viewer Modal */}
        {selectedNotes && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-center z-50 p-4 animate-fadeIn">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md animate-scaleIn">
              <div className="flex justify-between items-center border-b p-4">
                <h3 className="font-bold text-lg text-slate-800">Report Notes</h3>
                <button
                  onClick={() => setSelectedNotes(null)}
                  className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white font-semibold rounded-lg transition-all active:scale-95"
                >
                  Close
                </button>
              </div>
              <div className="p-4 max-h-[60vh] overflow-y-auto">
                
               <NotesViewer content={selectedNotes} />

              </div>
            </div>
          </div>
        )}

        {/* PDF Viewer Modal */}
          {selectedViewPdf && (
            <PdfViewer
              pdfUrl={selectedViewPdf}
              onClose={() => setSelectedViewPdf(null)}
            />
          )}
                  
        {/* Image Upload Options Modal - Mobile */}
        {showImageOptions && (
          <div className="fixed inset-0 bg-black/60 flex items-end justify-center z-50 md:hidden animate-fadeIn">
            <div className="bg-white rounded-t-3xl w-full p-5 animate-slideUp">
              <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mb-4"></div>
              <h2 className="text-xl font-bold mb-5">Upload Image</h2>
              <button
                className="w-full bg-blue-600 hover:bg-blue-700 text-white p-3 rounded-xl mb-3 font-semibold transition-all active:scale-95"
                onClick={() => {
                  setShowImageOptions(false);
                  imageCameraRef.current?.click();
                }}
              >
                📷 Camera
              </button>
              <button
                className="w-full bg-green-600 hover:bg-green-700 text-white p-3 rounded-xl mb-3 font-semibold transition-all active:scale-95"
                onClick={() => {
                  setShowImageOptions(false);
                  imageGalleryRef.current?.click();
                }}
              >
                🖼 Gallery
              </button>
              <button
                className="w-full bg-slate-200 hover:bg-slate-300 text-slate-700 p-3 rounded-xl font-semibold transition-all active:scale-95"
                onClick={() => setShowImageOptions(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Video Upload Options Modal - Mobile */}

          {showVideoOptions && (
            <div className="fixed inset-0 bg-black/60 flex items-end justify-center z-50 md:hidden animate-fadeIn">
              <div className="bg-white rounded-t-3xl w-full p-5 animate-slideUp">
                <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mb-4"></div>

                <h2 className="text-xl font-bold mb-2">Upload Videos</h2>
                <p className="text-sm text-slate-500 mb-5">
                  Select up to 5 videos ({selectedVideos.length}/5 selected)
                </p>

                <button
                  type="button"
                  disabled={selectedVideos.length >= 5}
                  className="w-full bg-purple-600 hover:bg-purple-700 text-white p-3 rounded-xl mb-3 font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => {
                    setShowVideoOptions(false);
                    videoCameraRef.current?.click();
                  }}
                >
                  🎥 Record Video
                </button>

                <button
                  type="button"
                  disabled={selectedVideos.length >= 5}
                  className="w-full bg-green-600 hover:bg-green-700 text-white p-3 rounded-xl mb-3 font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => {
                    setShowVideoOptions(false);
                    videoGalleryRef.current?.click();
                  }}
                >
                  📁 Gallery
                </button>

                <button
                  type="button"
                  className="w-full bg-slate-200 hover:bg-slate-300 text-slate-700 p-3 rounded-xl font-semibold transition-all active:scale-95"
                  onClick={() => setShowVideoOptions(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

 {/* Report Conversation Modal */}

{conversationReport && (
  <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-5">
    <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">

      {/* Header */}
      
            {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
            Report Conversation
          </h2>

          <p className="mt-1 truncate text-sm font-medium text-slate-500">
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
          className="shrink-0 rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-600 active:scale-95"
        >
          Close
        </button>
      </div>

            {/* Report Details */}
      <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
          Report Details
        </h3>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs font-medium text-slate-500">Date</p>
            <p className="mt-1 break-words text-sm font-semibold text-slate-800">
              {conversationReport.reportDate || "N/A"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs font-medium text-slate-500">Time</p>
            <p className="mt-1 break-words text-sm font-semibold text-slate-800">
              {conversationReport.reportTime || "N/A"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs font-medium text-slate-500">Status</p>
            <p className="mt-1 break-words text-sm font-semibold text-slate-800">
              {conversationReport.status || "N/A"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs font-medium text-slate-500">Priority</p>
            <p className="mt-1 break-words text-sm font-semibold text-slate-800">
              {conversationReport.priority || "N/A"}
            </p>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="min-h-[200px] flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4">

        {messagesLoading ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Loading messages...
          </p>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No messages yet. The client must send the first message.
          </p>
        ) : (
          messages.map((message) => {
            const isAdmin = message.senderRole === "ADMIN";

            return (
              <div
                key={message.id}
                className={`flex ${isAdmin ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${
                    isAdmin
                      ? "rounded-br-sm bg-blue-600 text-white"
                      : "rounded-bl-sm border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <p
                    className={`mb-1 text-xs font-bold ${
                      isAdmin ? "text-blue-100" : "text-slate-500"
                    }`}
                  >
                    {isAdmin ? "Admin" : "Client"}
                  </p>

                  <p className="whitespace-pre-wrap break-words text-sm">
                    {message.message}
                  </p>

                  <p
                    className={`mt-2 text-right text-[10px] ${
                      isAdmin ? "text-blue-100" : "text-slate-400"
                    }`}
                  >
                    {new Date(message.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
            );
          })
        )}

      </div>

      {/* Reply Box */}
      <div className="shrink-0 border-t border-slate-200 bg-white p-4">

        {messageError && (
          <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {messageError}
          </p>
        )}

        
        <textarea
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Type your reply to the client..."
          rows={3}
          maxLength={5000}
          disabled={
            messagesLoading ||
            messageSending ||
            !messages.some((message) => message.senderRole === "CLIENT")
          }
          className="w-full resize-y rounded-xl border border-slate-300 p-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100"
        />

        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            {newMessage.length}/5000 characters
          </p>

          <button
            type="button"
            onClick={handleSendMessage}
            disabled={
              messagesLoading ||
              messageSending ||
              !newMessage.trim() ||
              !messages.some((message) => message.senderRole === "CLIENT")
            }
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {messageSending ? "Sending..." : "Send Reply"}
          </button>
        </div>

        {!messagesLoading &&
          !messages.some((message) => message.senderRole === "CLIENT") && (
            <p className="mt-2 text-xs text-amber-600">
              You can reply after the client sends the first message.
            </p>
          )}
      </div>
    </div>
  </div>
)}

 </div>

      <style jsx>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(100%);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes scaleIn {
          from {
            opacity: 0;
            transform: scale(0.95);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
        .animate-slideDown {
          animation: slideDown 0.3s ease-out;
        }
        .animate-slideUp {
          animation: slideUp 0.3s ease-out;
        }
        .animate-fadeIn {
          animation: fadeIn 0.3s ease-out;
        }
        .animate-scaleIn {
          animation: scaleIn 0.3s ease-out;
        }
      `}</style>
    </DashboardLayout>
  );
}