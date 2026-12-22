import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { type DatabaseClient, getDb, closeSharedDb } from './client.js';
import { runMigrations } from './migrate.js';

const __filename = fileURLToPath(import.meta.url);

export async function seedDatabase(db: DatabaseClient): Promise<{ seeded: boolean; message: string }> {
  // Ensure schema is up to date before seeding
  await runMigrations(db);

  // Security invariant: public [DEMO] accounts must never hold admin or moderator roles
  await db.query("UPDATE users SET role = 'member' WHERE is_demo = TRUE AND role != 'member'");

  const existing = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM skill_fields');
  if (Number(existing.rows[0]?.count ?? '0') > 0) {
    const demoUsers = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM users WHERE is_demo = TRUE',
    );
    if (Number(demoUsers.rows[0]?.count ?? '0') > 0) {
      return { seeded: false, message: 'Seed data already present; skipping.' };
    }
  }

  const demoPasswordHash = await bcrypt.hash('DemoPassword123!', 10);

  await db.transaction(async (tx) => {
    // 1. Skill Fields (Taxonomy Root)
    const fields = [
      {
        id: 'field-cybersecurity',
        slug: 'cybersecurity',
        name: 'Cybersecurity',
        description: 'Defending networks, hardening code, verifying cryptography, and responding to incidents.',
        accent_tone: 'coral',
        sort_order: 1,
      },
      {
        id: 'field-ai',
        slug: 'artificial-intelligence',
        name: 'Artificial Intelligence',
        description: 'Training models, building reliable RAG & agent workflows, and serving safe AI at scale.',
        accent_tone: 'blue',
        sort_order: 2,
      },
      {
        id: 'field-systems',
        slug: 'cloud-systems',
        name: 'Cloud & Distributed Systems',
        description: 'Designing resilient infrastructure, observability pipelines, and high-throughput backends.',
        accent_tone: 'lime',
        sort_order: 3,
      },
    ];

    for (const f of fields) {
      await tx.query(
        `INSERT INTO skill_fields (id, slug, name, description, accent_tone, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [f.id, f.slug, f.name, f.description, f.accent_tone, f.sort_order],
      );
    }

    // 2. Sub-skills (Structured Taxonomy)
    const subSkills = [
      // Cybersecurity (8)
      {
        id: 'skill-net-defense',
        field_id: 'field-cybersecurity',
        slug: 'network-defense-ids',
        name: 'Network Defense & IDS/IPS',
        description: 'Packet inspection, firewall rules, Suricata/Zeek detection engineering, and segmentation.',
        sort_order: 1,
      },
      {
        id: 'skill-applied-crypto',
        field_id: 'field-cybersecurity',
        slug: 'applied-cryptography-zk',
        name: 'Applied Cryptography & ZK Proofs',
        description: 'TLS, key management, post-quantum primitives, secure enclaves, and zero-knowledge circuits.',
        sort_order: 2,
      },
      {
        id: 'skill-appsec',
        field_id: 'field-cybersecurity',
        slug: 'appsec-code-review',
        name: 'AppSec & Secure Code Review',
        description: 'Threat modeling, SAST/DAST, auth hardening, and eliminating OWASP Top 10 classes.',
        sort_order: 3,
      },
      {
        id: 'skill-cloud-sec',
        field_id: 'field-cybersecurity',
        slug: 'cloud-container-security',
        name: 'Cloud & Container Security',
        description: 'IAM least privilege, Kubernetes runtime policies, SBOM signing, and supply-chain defense.',
        sort_order: 4,
      },
      {
        id: 'skill-threat-intel',
        field_id: 'field-cybersecurity',
        slug: 'threat-intel-malware',
        name: 'Threat Intel & Malware Analysis',
        description: 'IOC enrichment, YARA rules, behavioral sandboxing, and adversary TTP mapping.',
        sort_order: 5,
      },
      {
        id: 'skill-incident-response',
        field_id: 'field-cybersecurity',
        slug: 'incident-response-dfir',
        name: 'Incident Response & Forensics',
        description: 'Containment playbooks, memory/disk forensics, log timelines, and post-incident recovery.',
        sort_order: 6,
      },
      {
        id: 'skill-iam-zerotrust',
        field_id: 'field-cybersecurity',
        slug: 'iam-zero-trust',
        name: 'Identity & Zero-Trust Architecture',
        description: 'OAuth2/OIDC, WebAuthn/Passkeys, SPIFFE/SPIRE, and workload identity federation.',
        sort_order: 7,
      },
      {
        id: 'skill-reverse-eng',
        field_id: 'field-cybersecurity',
        slug: 'reverse-engineering-pwn',
        name: 'Reverse Engineering & Binary Analysis',
        description: 'Ghidra/IDA disassembly, fuzzing with AFL++/libFuzzer, and memory-safety auditing.',
        sort_order: 8,
      },
      // Artificial Intelligence (8)
      {
        id: 'skill-llm-posttrain',
        field_id: 'field-ai',
        slug: 'llm-post-training',
        name: 'LLM Post-Training & Fine-Tuning',
        description: 'LoRA/QLoRA, DPO/RLHF alignment, instruction dataset curation, and domain adaptation.',
        sort_order: 1,
      },
      {
        id: 'skill-rag-vectors',
        field_id: 'field-ai',
        slug: 'rag-vector-search',
        name: 'RAG & Hybrid Retrieval Systems',
        description: 'Chunking strategies, pgvector/HNSW indexing, rerankers, and citation grounding.',
        sort_order: 2,
      },
      {
        id: 'skill-mlops-serving',
        field_id: 'field-ai',
        slug: 'mlops-gpu-serving',
        name: 'MLOps & GPU Inference Serving',
        description: 'vLLM/TGI serving, batching, model registries, latency profiling, and autoscaling.',
        sort_order: 3,
      },
      {
        id: 'skill-ai-evals',
        field_id: 'field-ai',
        slug: 'ai-safety-evals',
        name: 'AI Safety & Automated Evals',
        description: 'Red-teaming prompts, hallucination harnesses, guardrails, and regression benchmarks.',
        sort_order: 4,
      },
      {
        id: 'skill-cv-multimodal',
        field_id: 'field-ai',
        slug: 'computer-vision-multimodal',
        name: 'Computer Vision & Multimodal AI',
        description: 'Vision-language models, segmentation, OCR pipelines, and spatial grounding.',
        sort_order: 5,
      },
      {
        id: 'skill-rl-agents',
        field_id: 'field-ai',
        slug: 'agentic-planning-rl',
        name: 'Agentic Workflows & Tool Planning',
        description: 'Multi-step reasoning loops, structured tool calls, memory design, and verification.',
        sort_order: 6,
      },
      {
        id: 'skill-edge-quant',
        field_id: 'field-ai',
        slug: 'edge-ai-quantization',
        name: 'Edge AI & Model Quantization',
        description: 'GGUF/AWQ/FP8 quantization, ONNX Runtime, WebGPU, and low-footprint deployment.',
        sort_order: 7,
      },
      {
        id: 'skill-data-pipelines',
        field_id: 'field-ai',
        slug: 'synthetic-data-curation',
        name: 'Data Curation & Synthetic Pipelines',
        description: 'Deduplication, preference labeling, privacy scrubbing, and high-signal training corpora.',
        sort_order: 8,
      },
      // Cloud & Distributed Systems (4)
      {
        id: 'skill-dist-storage',
        field_id: 'field-systems',
        slug: 'distributed-storage-consensus',
        name: 'Distributed Storage & Consensus',
        description: 'Raft/Paxos, PostgreSQL internals, replication, and deterministic fault testing.',
        sort_order: 1,
      },
      {
        id: 'skill-k8s-platform',
        field_id: 'field-systems',
        slug: 'kubernetes-platform-eng',
        name: 'Kubernetes & Platform Engineering',
        description: 'Declarative IaC, GitOps, service meshes, and developer self-service platforms.',
        sort_order: 2,
      },
      {
        id: 'skill-ebpf-obs',
        field_id: 'field-systems',
        slug: 'ebpf-observability',
        name: 'eBPF & High-Scale Observability',
        description: 'OpenTelemetry tracing, kernel probes, Prometheus metrics, and SLO alerting.',
        sort_order: 3,
      },
      {
        id: 'skill-rust-systems',
        field_id: 'field-systems',
        slug: 'systems-rust-go',
        name: 'Systems Programming (Rust / Go)',
        description: 'Async runtimes, zero-copy networking, memory profiling, and CLI/daemon design.',
        sort_order: 4,
      },
    ];

    for (const s of subSkills) {
      await tx.query(
        `INSERT INTO sub_skills (id, field_id, slug, name, description, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [s.id, s.field_id, s.slug, s.name, s.description, s.sort_order],
      );
    }

    // 3. Clearly labeled DEMO Users with complementary profiles
    const users = [
      {
        id: 'user-alex',
        email: 'alex@demo.skillhive.dev',
        display_name: 'Alex Rivera [DEMO]',
        headline: 'Network Defense & Blue-Team Engineer learning Applied Cryptography',
        bio: 'I spend my days hardening enterprise networks with Zeek/Suricata and hunting lateral movement. Looking to pair with cryptography engineers to build privacy-preserving telemetry.',
        avatar_tone: 'peach',
        primary_field_id: 'field-cybersecurity',
        timezone: 'America/New_York',
        availability_hours_per_week: 8,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 64,
      },
      {
        id: 'user-elena',
        email: 'elena@demo.skillhive.dev',
        display_name: 'Dr. Elena Rostova [DEMO]',
        headline: 'Applied Cryptographer & ZK Researcher exploring Network Defense',
        bio: 'PhD in applied cryptography focused on threshold signatures and zero-knowledge proofs. I want hands-on guidance in practical packet telemetry and cloud perimeter defense.',
        avatar_tone: 'lavender',
        primary_field_id: 'field-cybersecurity',
        timezone: 'Europe/Berlin',
        availability_hours_per_week: 8,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 82,
      },
      {
        id: 'user-kenji',
        email: 'kenji@demo.skillhive.dev',
        display_name: 'Kenji Takahashi [DEMO]',
        headline: 'MLOps & vLLM Serving Specialist learning AI Safety Evals',
        bio: 'Built GPU inference clusters serving open-weight LLMs under 120ms p95. Looking for partners strong in automated evals, red-teaming, and alignment pipelines.',
        avatar_tone: 'sky',
        primary_field_id: 'field-ai',
        timezone: 'America/Los_Angeles',
        availability_hours_per_week: 12,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 76,
      },
      {
        id: 'user-amina',
        email: 'amina@demo.skillhive.dev',
        display_name: 'Amina Okafor [DEMO]',
        headline: 'AI Safety & RAG Evaluation Lead learning GPU Inference Serving',
        bio: 'Designed automated hallucination & jailbreak benchmarks for clinical assistants. Want to learn quantization and low-latency vLLM production serving.',
        avatar_tone: 'mint',
        primary_field_id: 'field-ai',
        timezone: 'Europe/London',
        availability_hours_per_week: 10,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 88,
      },
      {
        id: 'user-marcus',
        email: 'marcus@demo.skillhive.dev',
        display_name: 'Marcus Vance [DEMO]',
        headline: 'Cloud & Kubernetes Security Architect exploring Threat Intel',
        bio: 'Hardening multi-tenant Kubernetes clusters and supply-chain signing. Looking to swap cloud defense notes for threat intelligence & malware analysis workflows.',
        avatar_tone: 'lime',
        primary_field_id: 'field-cybersecurity',
        timezone: 'America/Chicago',
        availability_hours_per_week: 6,
        looking_for_cofounder: false,
        role: 'member',
        trust_score: 52,
      },
      {
        id: 'user-priya',
        email: 'priya@demo.skillhive.dev',
        display_name: 'Priya Nair [DEMO]',
        headline: 'Malware Analyst & DFIR Responder learning Cloud Security',
        bio: 'Reverse-engineering payloads and writing YARA rules for nonprofit SOCs. Want to level up on Kubernetes runtime security and IAM federation.',
        avatar_tone: 'peach',
        primary_field_id: 'field-cybersecurity',
        timezone: 'Asia/Kolkata',
        availability_hours_per_week: 7,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 71,
      },
      {
        id: 'user-sofia',
        email: 'sofia@demo.skillhive.dev',
        display_name: 'Sofia Rossi [DEMO]',
        headline: 'Multimodal CV Engineer exploring Agentic Tool Planning',
        bio: 'Built document OCR and vision-language pipelines for accessibility tools. Looking to learn reliable agent tool-use and LoRA fine-tuning.',
        avatar_tone: 'mint',
        primary_field_id: 'field-ai',
        timezone: 'Europe/Rome',
        availability_hours_per_week: 10,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 60,
      },
      {
        id: 'user-david',
        email: 'david@demo.skillhive.dev',
        display_name: 'David Kim [DEMO]',
        headline: 'LLM Post-Training & Agent Builder learning Multimodal Vision',
        bio: 'Fine-tuning open models with DPO and building deterministic agent harnesses. Curious to partner with computer-vision folks on edge multimodal apps.',
        avatar_tone: 'sky',
        primary_field_id: 'field-ai',
        timezone: 'America/Toronto',
        availability_hours_per_week: 12,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 69,
      },
      {
        id: 'user-samir',
        email: 'samir@demo.skillhive.dev',
        display_name: 'Samir Haddad [DEMO]',
        headline: 'Rust Systems & eBPF Engineer bridging Cloud & Security',
        bio: 'Writing low-overhead eBPF network probes in Rust. Looking to collaborate with AppSec and AI inference builders on open-source observability.',
        avatar_tone: 'lavender',
        primary_field_id: 'field-systems',
        timezone: 'Europe/Paris',
        availability_hours_per_week: 9,
        looking_for_cofounder: true,
        role: 'member',
        trust_score: 74,
      },
      {
        id: 'user-maya',
        email: 'maya@demo.skillhive.dev',
        display_name: 'Maya Chen [DEMO]',
        headline: 'AppSec & Zero-Trust Identity Mentor exploring AI Safety Evals',
        bio: 'Facilitating peer learning pods at SkillHive and mentoring civic-tech builders on OAuth/Passkeys and secure code review.',
        avatar_tone: 'coral',
        primary_field_id: 'field-cybersecurity',
        timezone: 'America/Los_Angeles',
        availability_hours_per_week: 10,
        looking_for_cofounder: false,
        role: 'member',
        trust_score: 95,
      },
    ];

    for (const u of users) {
      await tx.query(
        `INSERT INTO users (
          id, email, password_hash, display_name, headline, bio, avatar_tone,
          primary_field_id, timezone, availability_hours_per_week,
          looking_for_cofounder, role, trust_score, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE)
        ON CONFLICT (id) DO NOTHING`,
        [
          u.id,
          u.email,
          demoPasswordHash,
          u.display_name,
          u.headline,
          u.bio,
          u.avatar_tone,
          u.primary_field_id,
          u.timezone,
          u.availability_hours_per_week,
          u.looking_for_cofounder,
          u.role,
          u.trust_score,
        ],
      );
    }

    // 4. User Skills (Complementary Strengths & Learning Goals)
    const userSkills: Array<[string, string, number, boolean, number, number]> = [
      // Alex: strong in Network Defense & IR; wants to learn Applied Crypto & Cloud Security
      ['user-alex', 'skill-net-defense', 5, false, 5, 5],
      ['user-alex', 'skill-incident-response', 4, false, 5, 4],
      ['user-alex', 'skill-applied-crypto', 1, true, 4, 0],
      ['user-alex', 'skill-cloud-sec', 2, true, 4, 1],
      ['user-alex', 'skill-ebpf-obs', 2, true, 4, 1],

      // Elena: strong in Applied Cryptography & IAM; wants to learn Network Defense & IR
      ['user-elena', 'skill-applied-crypto', 5, false, 5, 6],
      ['user-elena', 'skill-iam-zerotrust', 4, false, 5, 4],
      ['user-elena', 'skill-net-defense', 1, true, 4, 0],
      ['user-elena', 'skill-incident-response', 2, true, 4, 1],

      // Kenji: strong in MLOps/GPU Serving & Edge Quantization; wants to learn AI Safety Evals & RAG
      ['user-kenji', 'skill-mlops-serving', 5, false, 5, 5],
      ['user-kenji', 'skill-edge-quant', 4, false, 5, 3],
      ['user-kenji', 'skill-ai-evals', 1, true, 4, 0],
      ['user-kenji', 'skill-rag-vectors', 2, true, 4, 1],

      // Amina: strong in AI Safety Evals & RAG; wants to learn MLOps GPU Serving & Quantization
      ['user-amina', 'skill-ai-evals', 5, false, 5, 4],
      ['user-amina', 'skill-rag-vectors', 5, false, 5, 4],
      ['user-amina', 'skill-mlops-serving', 1, true, 4, 0],
      ['user-amina', 'skill-edge-quant', 2, true, 4, 1],

      // Marcus: strong in Cloud/Container Sec & K8s; wants to learn Threat Intel & Malware
      ['user-marcus', 'skill-cloud-sec', 5, false, 5, 5],
      ['user-marcus', 'skill-k8s-platform', 4, false, 5, 4],
      ['user-marcus', 'skill-threat-intel', 1, true, 4, 0],
      ['user-marcus', 'skill-reverse-eng', 1, true, 3, 0],

      // Priya: strong in Threat Intel, Malware & Reverse Eng; wants to learn Cloud/Container Sec
      ['user-priya', 'skill-threat-intel', 5, false, 5, 4],
      ['user-priya', 'skill-reverse-eng', 4, false, 5, 3],
      ['user-priya', 'skill-incident-response', 4, false, 5, 4],
      ['user-priya', 'skill-cloud-sec', 1, true, 4, 0],
      ['user-priya', 'skill-k8s-platform', 2, true, 4, 1],

      // Sofia: strong in Computer Vision & Data Pipelines; wants to learn Agentic RL & LLM Post-Training
      ['user-sofia', 'skill-cv-multimodal', 5, false, 5, 4],
      ['user-sofia', 'skill-data-pipelines', 4, false, 5, 3],
      ['user-sofia', 'skill-rl-agents', 1, true, 4, 0],
      ['user-sofia', 'skill-llm-posttrain', 2, true, 4, 1],

      // David: strong in LLM Post-Training & Agentic RL; wants to learn Computer Vision & Edge AI
      ['user-david', 'skill-llm-posttrain', 5, false, 5, 3],
      ['user-david', 'skill-rl-agents', 5, false, 5, 3],
      ['user-david', 'skill-cv-multimodal', 1, true, 4, 0],
      ['user-david', 'skill-edge-quant', 2, true, 4, 1],

      // Samir: strong in Rust & eBPF & Distributed Storage; wants to learn AppSec & MLOps Serving
      ['user-samir', 'skill-rust-systems', 5, false, 5, 6],
      ['user-samir', 'skill-ebpf-obs', 5, false, 5, 4],
      ['user-samir', 'skill-dist-storage', 4, false, 5, 4],
      ['user-samir', 'skill-appsec', 2, true, 4, 1],
      ['user-samir', 'skill-mlops-serving', 2, true, 4, 1],

      // Maya: strong in AppSec & IAM Zero Trust; wants to learn AI Safety Evals
      ['user-maya', 'skill-appsec', 5, false, 5, 7],
      ['user-maya', 'skill-iam-zerotrust', 5, false, 5, 6],
      ['user-maya', 'skill-ai-evals', 2, true, 4, 1],
    ];

    for (let i = 0; i < userSkills.length; i++) {
      const [userId, subSkillId, prof, isGoal, target, yrs] = userSkills[i];
      await tx.query(
        `INSERT INTO user_skills (id, user_id, sub_skill_id, proficiency, is_learning_goal, target_proficiency, years_experience)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (user_id, sub_skill_id) DO NOTHING`,
        [`uskill-${i + 1}`, userId, subSkillId, prof, isGoal, target, yrs],
      );
    }

    // 5. Micro-communities
    const communities = [
      {
        id: 'comm-crypto-net',
        name: 'Zero-Trust & Packet Craft [DEMO]',
        slug: 'zero-trust-packet-craft',
        field_id: 'field-cybersecurity',
        topic: 'Pairing network telemetry defenders with applied cryptographers',
        learning_goal: 'Build an open-source encrypted DNS & Zeek anomaly lab together over 4 weeks.',
        description:
          'A tight-knit 8-person pod where network blue-teamers teach live packet capture analysis while cryptographers walk through TLS 1.3 key schedules and ZK attestation.',
        max_members: 8,
        created_by: 'user-alex',
      },
      {
        id: 'comm-evals-serving',
        name: 'Fast & Safe Inference Pod [DEMO]',
        slug: 'fast-safe-inference-pod',
        field_id: 'field-ai',
        topic: 'Combining low-latency GPU serving with automated safety evals',
        learning_goal: 'Ship a reproducible quantized vLLM benchmark harness with automated jailbreak checks.',
        description:
          'MLOps builders and AI safety researchers pairing up so safety checks run at production speed without breaking p95 latency.',
        max_members: 10,
        created_by: 'user-kenji',
      },
      {
        id: 'comm-cloud-dfir',
        name: 'Cloud Forensics & Threat Lab [DEMO]',
        slug: 'cloud-forensics-threat-lab',
        field_id: 'field-cybersecurity',
        topic: 'Kubernetes runtime defense meets malware reverse engineering',
        learning_goal: 'Practice container escape forensics and write portable Falco + YARA detections.',
        description:
          'Collaborative study pod sharing real sandbox captures, Kubernetes audit trails, and purple-team hardening checklists.',
        max_members: 10,
        created_by: 'user-priya',
      },
      {
        id: 'comm-multimodal-agents',
        name: 'Multimodal Civic Agents [DEMO]',
        slug: 'multimodal-civic-agents',
        field_id: 'field-ai',
        topic: 'Bridging vision-language models with reliable agent tool loops',
        learning_goal: 'Prototype an offline-capable accessibility assistant for community clinics.',
        description:
          'Computer vision engineers and agent builders teaming up on lightweight quantization and grounded document extraction.',
        max_members: 8,
        created_by: 'user-sofia',
      },
    ];

    for (const c of communities) {
      await tx.query(
        `INSERT INTO communities (id, name, slug, field_id, topic, learning_goal, description, max_members, visibility, created_by, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'public',$9,TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.name, c.slug, c.field_id, c.topic, c.learning_goal, c.description, c.max_members, c.created_by],
      );
    }

    const memberships: Array<[string, string, string]> = [
      ['comm-crypto-net', 'user-alex', 'host'],
      ['comm-crypto-net', 'user-elena', 'mentor'],
      ['comm-crypto-net', 'user-maya', 'mentor'],
      ['comm-crypto-net', 'user-samir', 'member'],
      ['comm-evals-serving', 'user-kenji', 'host'],
      ['comm-evals-serving', 'user-amina', 'mentor'],
      ['comm-evals-serving', 'user-david', 'member'],
      ['comm-cloud-dfir', 'user-priya', 'host'],
      ['comm-cloud-dfir', 'user-marcus', 'mentor'],
      ['comm-cloud-dfir', 'user-alex', 'member'],
      ['comm-multimodal-agents', 'user-sofia', 'host'],
      ['comm-multimodal-agents', 'user-david', 'mentor'],
      ['comm-multimodal-agents', 'user-amina', 'member'],
    ];

    for (let i = 0; i < memberships.length; i++) {
      const [cid, uid, role] = memberships[i];
      await tx.query(
        `INSERT INTO community_members (id, community_id, user_id, role)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (community_id, user_id) DO NOTHING`,
        [`cmem-${i + 1}`, cid, uid, role],
      );
    }

    // 6. Community Messages & Threads
    const messages = [
      {
        id: 'msg-1',
        community_id: 'comm-crypto-net',
        author_id: 'user-alex',
        parent_id: null,
        thread_title: 'Week 1 Thread: Reading JA4 TLS fingerprints in Zeek',
        content:
          'Welcome everyone! I uploaded our sanitized PCAP lab notes in Resources. Curious how Elena checks certificate transparency anomalies on top of JA4.',
      },
      {
        id: 'msg-2',
        community_id: 'comm-crypto-net',
        author_id: 'user-elena',
        parent_id: 'msg-1',
        thread_title: null,
        content:
          'Great starter lab Alex! You can verify SCT inclusion proofs offline without calling external CT logs—happy to walk through the Ed25519 verification step on Thursday.',
      },
      {
        id: 'msg-3',
        community_id: 'comm-crypto-net',
        author_id: 'user-samir',
        parent_id: null,
        thread_title: null,
        content:
          'Just wired an eBPF ring-buffer exporter for socket metadata—drops CPU overhead below 1.2% on 10Gbps test traffic.',
      },
      {
        id: 'msg-4',
        community_id: 'comm-evals-serving',
        author_id: 'user-kenji',
        parent_id: null,
        thread_title: 'Latency impact of inline guardrail classifiers on vLLM',
        content:
          'Running Llama-3.3-70B FP8 on 2x H100 gives 42ms TTFT, but adding a naive synchronous safety model adds 90ms. How do you run evals async without leaking unsafe chunks?',
      },
      {
        id: 'msg-5',
        community_id: 'comm-evals-serving',
        author_id: 'user-amina',
        parent_id: 'msg-4',
        thread_title: null,
        content:
          'Token-window streaming check! Buffer 16 tokens in a tiny sliding classifier running on a dedicated CUDA stream so users never wait on full-response checks.',
      },
      {
        id: 'msg-6',
        community_id: 'comm-cloud-dfir',
        author_id: 'user-priya',
        parent_id: null,
        thread_title: 'Dissecting an obfuscated container entrypoint script',
        content:
          'Posted a safe walkthrough of a crypto-miner entrypoint sample in Resources. Would love Marcus’s eyes on which Kubernetes PodSecurity admission policy stops it earliest.',
      },
    ];

    for (const m of messages) {
      await tx.query(
        `INSERT INTO community_messages (id, community_id, author_id, parent_id, thread_title, content)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO NOTHING`,
        [m.id, m.community_id, m.author_id, m.parent_id, m.thread_title, m.content],
      );
    }

    // 7. Curated Shared Resources
    const resources = [
      {
        id: 'res-1',
        community_id: 'comm-crypto-net',
        author_id: 'user-elena',
        title: 'Illustrated TLS 1.3 Handshake & Key Schedule Notes',
        resource_type: 'link',
        url: 'https://tls13.xargs.org/',
        content: 'Byte-by-byte interactive walkthrough of every TLS 1.3 handshake message and HKDF derivation.',
        tags: ['cryptography', 'tls13', 'primer'],
        upvote_count: 5,
      },
      {
        id: 'res-2',
        community_id: 'comm-crypto-net',
        author_id: 'user-alex',
        title: 'Zeek + Suricata Blue-Team Triage Cheat Sheet',
        resource_type: 'note',
        url: null,
        content:
          '1. Start with conn.log anomalous durations & byte ratios.\n2. Correlate ssl.log JA4 hashes against known C2 beacons.\n3. Pivot into dns.log NXDOMAIN spikes per internal host.',
        tags: ['zeek', 'network-defense', 'playbook'],
        upvote_count: 4,
      },
      {
        id: 'res-3',
        community_id: 'comm-evals-serving',
        author_id: 'user-amina',
        title: 'RAG Faithfulness & Groundedness Eval Checklist',
        resource_type: 'note',
        url: null,
        content:
          'Score every generated claim against retrieved context spans: (a) Context Recall, (b) Claim Entailment, (c) Refusal Calibration on out-of-domain queries.',
        tags: ['evals', 'rag', 'ai-safety'],
        upvote_count: 6,
      },
      {
        id: 'res-4',
        community_id: 'comm-evals-serving',
        author_id: 'user-kenji',
        title: 'vLLM Production Tuning & PagedAttention Guide',
        resource_type: 'link',
        url: 'https://docs.vllm.ai/en/latest/performance/optimization.html',
        content: 'Reference tuning knobs for KV-cache utilization, chunked prefill, and FP8 serving.',
        tags: ['vllm', 'mlops', 'latency'],
        upvote_count: 3,
      },
      {
        id: 'res-5',
        community_id: 'comm-cloud-dfir',
        author_id: 'user-marcus',
        title: 'Kubernetes Restricted Pod Security Standards Baseline',
        resource_type: 'link',
        url: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/',
        content: 'Baseline & Restricted enforcement rules that block hostPath mounts and privilege escalation.',
        tags: ['kubernetes', 'cloud-security'],
        upvote_count: 4,
      },
    ];

    for (const r of resources) {
      await tx.query(
        `INSERT INTO community_resources (id, community_id, author_id, title, resource_type, url, content, tags, upvote_count)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
         ON CONFLICT (id) DO NOTHING`,
        [r.id, r.community_id, r.author_id, r.title, r.resource_type, r.url, r.content, JSON.stringify(r.tags), r.upvote_count],
      );
    }

    // 8. Upskill Endorsements ("Taught Me")
    const endorsements = [
      {
        id: 'end-1',
        from_user_id: 'user-alex',
        to_user_id: 'user-elena',
        sub_skill_id: 'skill-applied-crypto',
        community_id: 'comm-crypto-net',
        interaction_type: 'taught_me',
        note: 'Elena walked me through Ed25519 signature verification & SCT proofs in 30 minutes—finally clicked!',
      },
      {
        id: 'end-2',
        from_user_id: 'user-elena',
        to_user_id: 'user-alex',
        sub_skill_id: 'skill-net-defense',
        community_id: 'comm-crypto-net',
        interaction_type: 'pair_session',
        note: 'Alex showed me how to spot beaconing patterns in Zeek conn.log on real traffic captures.',
      },
      {
        id: 'end-3',
        from_user_id: 'user-kenji',
        to_user_id: 'user-amina',
        sub_skill_id: 'skill-ai-evals',
        community_id: 'comm-evals-serving',
        interaction_type: 'taught_me',
        note: 'Amina helped me replace brittle regex checks with a calibrated entailment eval harness.',
      },
      {
        id: 'end-4',
        from_user_id: 'user-amina',
        to_user_id: 'user-kenji',
        sub_skill_id: 'skill-mlops-serving',
        community_id: 'comm-evals-serving',
        interaction_type: 'code_review',
        note: 'Kenji profiled our inference queue and cut p95 latency in half with continuous batching.',
      },
    ];

    for (const e of endorsements) {
      await tx.query(
        `INSERT INTO upskill_endorsements (id, from_user_id, to_user_id, sub_skill_id, community_id, interaction_type, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [e.id, e.from_user_id, e.to_user_id, e.sub_skill_id, e.community_id, e.interaction_type, e.note],
      );
    }

    // 9. Co-Founder / Project Ideas
    const projects = [
      {
        id: 'proj-1',
        creator_id: 'user-alex',
        title: 'ZK-Pulse Telemetry [DEMO]',
        tagline: 'Privacy-preserving network threat sharing for community hospitals & NGOs',
        description:
          'Small clinics cannot share raw network logs due to patient privacy. We are building an open-source edge collector that verifies threat indicators using zero-knowledge proofs before sharing IOCs across trusted collectives.',
        field_id: 'field-cybersecurity',
        stage: 'prototype',
        looking_for_role: 'Cryptography & Zero-Trust Co-Founder',
        required_sub_skills: ['skill-applied-crypto', 'skill-iam-zerotrust', 'skill-rust-systems'],
        commitment_hours: 10,
      },
      {
        id: 'proj-2',
        creator_id: 'user-amina',
        title: 'OpenEval Studio [DEMO]',
        tagline: 'Continuous safety & hallucination regression testing for civic AI teams',
        description:
          'Helping small public-interest AI teams ship reliable assistants without enterprise budgets. We need an MLOps co-founder to optimize quantized batch runner throughput on single-GPU servers.',
        field_id: 'field-ai',
        stage: 'mvp',
        looking_for_role: 'MLOps & Inference Infrastructure Co-Founder',
        required_sub_skills: ['skill-mlops-serving', 'skill-edge-quant', 'skill-k8s-platform'],
        commitment_hours: 12,
      },
      {
        id: 'proj-3',
        creator_id: 'user-sofia',
        title: 'DocuBridge Offline [DEMO]',
        tagline: 'Local multimodal assistant translating handwritten intake forms for rural clinics',
        description:
          'Runs quantized vision-language models on modest clinic hardware with structured verification loops so community health workers stay in control.',
        field_id: 'field-ai',
        stage: 'idea',
        looking_for_role: 'Agentic Planning & Post-Training Partner',
        required_sub_skills: ['skill-rl-agents', 'skill-llm-posttrain', 'skill-edge-quant'],
        commitment_hours: 8,
      },
      {
        id: 'proj-4',
        creator_id: 'user-priya',
        title: 'KubeTrace Replay [DEMO]',
        tagline: 'Automated forensic timeline generator for compromised Kubernetes pods',
        description:
          'Captures container filesystem diffs, eBPF syscalls, and Kubernetes audit logs into an interactive post-incident story for lean security teams.',
        field_id: 'field-cybersecurity',
        stage: 'idea',
        looking_for_role: 'Cloud Security & eBPF Systems Teammate',
        required_sub_skills: ['skill-cloud-sec', 'skill-k8s-platform', 'skill-ebpf-obs'],
        commitment_hours: 8,
      },
    ];

    for (const p of projects) {
      await tx.query(
        `INSERT INTO projects (id, creator_id, title, tagline, description, field_id, stage, looking_for_role, required_sub_skills, commitment_hours, status, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,'open',TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.creator_id,
          p.title,
          p.tagline,
          p.description,
          p.field_id,
          p.stage,
          p.looking_for_role,
          JSON.stringify(p.required_sub_skills),
          p.commitment_hours,
        ],
      );
    }

    // 10. Sample Collaboration Request & Notifications & Moderation Report
    await tx.query(
      `INSERT INTO collaboration_requests (id, project_id, sender_id, recipient_id, direction, pitch_message, status)
       VALUES ($1,$2,$3,$4,'applicant_to_owner',$5,'pending')
       ON CONFLICT (id) DO NOTHING`,
      [
        'creq-1',
        'proj-1',
        'user-elena',
        'user-alex',
        'Loved your Zeek lab notes! My research in compact ZK membership proofs maps directly to privacy-preserving IOC sharing. Let’s build a weekend PoC.',
      ],
    );

    const notifications = [
      {
        id: 'notif-1',
        user_id: 'user-alex',
        type: 'collaboration_request',
        title: 'New co-founder interest on ZK-Pulse Telemetry [DEMO]',
        body: 'Dr. Elena Rostova [DEMO] sent a collaboration request with 94% skill complementarity.',
        link_tab: 'projects',
      },
      {
        id: 'notif-2',
        user_id: 'user-alex',
        type: 'endorsement',
        title: 'Elena endorsed your Network Defense & IDS/IPS skills',
        body: 'Peer endorsement recorded from Zero-Trust & Packet Craft [DEMO] (+6 trust score).',
        link_tab: 'profile',
      },
      {
        id: 'notif-3',
        user_id: 'user-kenji',
        type: 'endorsement',
        title: 'Amina marked "taught_me" for MLOps & GPU Inference Serving',
        body: 'Your code review session in Fast & Safe Inference Pod [DEMO] boosted your trust score.',
        link_tab: 'profile',
      },
    ];

    for (const n of notifications) {
      await tx.query(
        `INSERT INTO notifications (id, user_id, type, title, body, link_tab, is_read)
         VALUES ($1,$2,$3,$4,$5,$6,FALSE)
         ON CONFLICT (id) DO NOTHING`,
        [n.id, n.user_id, n.type, n.title, n.body, n.link_tab],
      );
    }

    await tx.query(
      `INSERT INTO moderation_reports (id, reporter_id, target_type, target_id, reason, details, status)
       VALUES ($1,$2,'message',$3,'Off-topic promo check','Demo report: verifying moderator queue workflow for community safety.', 'open')
       ON CONFLICT (id) DO NOTHING`,
      ['rep-demo-1', 'user-marcus', 'msg-3'],
    );
  });

  return { seeded: true, message: 'Seeded SkillHive taxonomy and clearly labeled [DEMO] dataset.' };
}

const isCliEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCliEntry) {
  (async () => {
    const db = await getDb();
    try {
      const result = await seedDatabase(db);
      console.log(`[seed] (${db.driver}) ${result.message}`);
    } finally {
      await closeSharedDb();
    }
  })().catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  });
}
