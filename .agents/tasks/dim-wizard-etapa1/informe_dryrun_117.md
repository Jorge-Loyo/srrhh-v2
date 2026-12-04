# Dry-run: actividades para puestos del padron sin actividad abierta

- Base: ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech. Solo lectura, no se escribio nada.
- Criterio: dim_puestos.padron_exist = 2026-12-01 (el mas reciente) y sin ninguna actividad abierta: 117 puestos.
- Regla: todo puesto del padron sin actividad abierta queda con una abierta, sin otros filtros. Codigo: el de su ultima actividad con codigo real, si no el del mapeo MSGC, si no vacio (con incidencia si es gestionable). Nunca el numero de carrera.
- Se abren: 117 (a: sin ninguna actividad 87; b: solo cerradas el mismo dia 0; c: con historial cerrado con fecha real 30).
- Con codigo: 2; sin codigo: 115 (con incidencia: 71).
- Informativo (no condiciona): con documento de respaldo 117, con concurso abierto 0, con ambos 0, con ninguno 0.
- Fecha desde de las actividades nuevas: la del dia en que se aplique.

## (a) Sin ninguna actividad

| id_sial_rol | carrera | efector | puesto | c�digo de cargo | origen | incidencia | justifica | documento | concurso abierto |
|---|---|---|---|---|---|---|---|---|---|
| 001709725-3 | 37 | SSAH | medico de planta |  | sin_codigo | si | documento | RESOL/4474/MSGC/2026 (doc_respald_alta) |  |
| 001760568-3 | 24 | HEPTA | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4794/MSGC/2026 (doc_respald_alta) |  |
| 001754148-2 | 37 | SSAPAC | psicopedagogo de planta |  | sin_codigo | si | documento | RESOL/4822/MSGC/2026 (doc_respald_alta) |  |
| 001825270-1 | 87 | HNJTB | licenciado en enfermeria |  | sin_codigo | si | documento | DI/141/HNJTB/2026 (doc_respald_alta) |  |
| 001825269-1 | 87 | HNJTB | enfermero profesional |  | sin_codigo | si | documento | DI/134/HNJTB/2026 (doc_respald_alta) |  |
| 001017315-3 | 37 | HNJTB | jefe departamento (02) |  | sin_codigo | si | documento | RESOL/4279/MSGC/2026 (doc_respald_alta) |  |
| 001597224-2 | 37 | HNJTB | jefe seccion (06) |  | sin_codigo | si | documento | RESOL/4863/MSGC/2026 (doc_respald_alta) |  |
| 001825821-1 | 87 | HNBM | enfermero profesional |  | sin_codigo | si | documento | DI/166/HNBM/2026 (doc_respald_alta) |  |
| 001825843-1 | 87 | HNBM | enfermero profesional |  | sin_codigo | si | documento | DI/159/HNBM/2026 (doc_respald_alta) |  |
| 001825818-1 | 87 | HNBM | enfermero profesional |  | sin_codigo | si | documento | DI/170/HNBM/2026 (doc_respald_alta) |  |
| 001825824-1 | 87 | HNBM | enfermero profesional |  | sin_codigo | si | documento | DI/158/HNBM/2026 (doc_respald_alta) |  |
| 001825905-1 | 23 | HNBM | psicologo de guardia |  | sin_codigo | si | documento | RESOL/4887/MSGC/2026 (doc_respald_alta) |  |
| 001015214-2 | 83 | HNBM | analista de control de gestion operativoadministrativa |  | sin_codigo |  | documento | RESOL/3052/SSGRH/2026 (doc_respald_alta) |  |
| 001448144-3 | 37 | TPRPS | jefe seccion (06) |  | sin_codigo | si | documento | RESOL/4658/MSGC/2026 (doc_respald_alta) |  |
| 001082542-7 | 37 | HGNPE | jefe division (04) |  | sin_codigo | si | documento | RESOL/4867/MSGC/2026 (doc_respald_alta) |  |
| 001825399-1 | 23 | HGNRG | kinesiologo de guardia |  | sin_codigo | si | documento | RESOL/4886/MSGC/2026 (doc_respald_alta) |  |
| 001825825-1 | 87 | HNBM | enfermero profesional |  | sin_codigo | si | documento | DI/165/HNBM/2026 (doc_respald_alta) |  |
| 001506737-1 | 83 | HGNPE | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | EXP/479964/MGEYA/2012 (doc_respald_alta) |  |
| 001634926-1 | 83 | HGNPE | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | RES/2733/SSCDFTP/2018 (doc_respald_alta) |  |
| 001653065-3 | 37 | HNBM | medico de planta |  | sin_codigo | si | documento | RESOL/4617/MSGC/2026 (doc_respald_alta) |  |
| 001825277-1 | 23 | HGNRG | kinesiologo de guardia |  | sin_codigo | si | documento | RESOL/4845/MSGC/2026 (doc_respald_alta) |  |
| 001114923-1 | 83 | DGSAM | auxiliar administrativo |  | sin_codigo |  | documento | DIS/9999/GCABA/2009 (doc_respald_alta) |  |
| 001635349-2 | 87 | HMIRS | licenciado en enfermeria |  | sin_codigo | si | documento | DI/237/HMIRS/2026 (doc_respald_alta) |  |
| 001755115-3 | 37 | HMIRS | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4763/MSGC/2026 (doc_respald_alta) |  |
| 001722610-4 | 23 | HMIRS | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4638/MSGC/2026 (doc_respald_alta) |  |
| 001159235-3 | 24 | HGNPE | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4794/MSGC/2026 (doc_respald_alta) |  |
| 001825601-1 | 23 | HGAPP | psicologo de guardia |  | sin_codigo | si | documento | RESOL/4967/MSGC/2026 (doc_respald_alta) |  |
| 001632770-1 | 83 | HMIRS | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | RES/594/SSCDFTP/2018 (doc_respald_alta) |  |
| 001825061-1 | 37 | SSAPAC | nutricionista dietista de planta |  | sin_codigo | si | documento | RESOL/4762/MSGC/2026 (doc_respald_alta) |  |
| 001611195-2 | 37 | HGADS | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4517/MSGC/2026 (doc_respald_alta) |  |
| 001733786-4 | 37 | HIFJM | medico de planta |  | sin_codigo | si | documento | RESOL/4787/MSGC/2026 (doc_respald_alta) |  |
| 001084477-1 | 83 | HIFJM | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | DIS/9999/GCABA/2009 (doc_respald_alta) |  |
| 001102833-1 | 83 | HIFJM | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | DIS/9999/GCABA/2009 (doc_respald_alta) |  |
| 001826458-1 | 83 | HGAT | camillero |  | sin_codigo | si | documento | RESOL/4705/MSGC/2026 (doc_respald_alta) |  |
| 001754078-3 | 23 | HGAT | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4682/MSGC/2026 (doc_respald_alta) |  |
| 001753559-2 | 37 | HGAT | terapista ocupacional de planta |  | sin_codigo | si | documento | RESOL/4770/MSGC/2026 (doc_respald_alta) |  |
| 001825079-1 | 24 | HGATA | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4793/MSGC/2026 (doc_respald_alta) |  |
| 001822453-1 | 24 | HGATA | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4594/MSGC/2026 (doc_respald_alta) |  |
| 001806586-3 | 23 | HGATA | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4743/MSGC/2026 (doc_respald_alta) |  |
| 001683295-1 | 83 | HGATA | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | RES/7803/SSCDFTP/2019 (doc_respald_alta) |  |
| 001825714-1 | 23 | HGACA | profesional guardia medico |  | sin_codigo | si | documento | RESOL/4626/MSGC/2026 (doc_respald_alta) |  |
| 001030764-1 | 83 | HMOMC | asistente de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | DIS/9999/GCABA/2009 (doc_respald_alta) |  |
| 001754938-3 | 37 | HGACA | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4734/MSGC/2026 (doc_respald_alta) |  |
| 001825513-1 | 23 | HGACA | profesional guardia medico |  | sin_codigo | si | documento | RESOL/4588/MSGC/2026 (doc_respald_alta) |  |
| 001825565-1 | 87 | HGATA | licenciado en enfermeria |  | sin_codigo | si | documento | DI/217/HGATA/2026 (doc_respald_alta) |  |
| 001557603-1 | 83 | HGATA | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | RES/17/MHGC/2014 (doc_respald_alta) |  |
| 001826056-1 | 24 | HGACD | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4794/MSGC/2026 (doc_respald_alta) |  |
| 001755217-3 | 37 | HGAJAF | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4581/MSGC/2026 (doc_respald_alta) |  |
| 001078944-2 | 87 | HGAJAF | licenciado en enfermeria |  | sin_codigo | si | documento | RESOL/3080/SSGRH/2026 (doc_respald_alta) |  |
| 001590139-1 | 83 | HGAJAF | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | RES/1868/MMGC/2015 (doc_respald_alta) |  |
| 001726034-2 | 23 | HGAPP | psicologo de guardia |  | sin_codigo | si | documento | RESOL/4806/MSGC/2026 (doc_respald_alta) |  |
| 001712125-5 | 37 | HGAIP | profesional guardia medico |  | sin_codigo | si | documento | RESOL/4519/MSGC/2026 (doc_respald_alta) |  |
| 001721163-3 | 37 | HGAIP | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4540/MSGC/2026 (doc_respald_alta) |  |
| 001825090-1 | 24 | HGAIP | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4793/MSGC/2026 (doc_respald_alta) |  |
| 001733890-4 | 37 | HGAIP | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4676/MSGC/2026 (doc_respald_alta) |  |
| 001541842-5 | 83 | HGAIP | asistente de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | EE/555744/DGCACTYSV/2017 (doc_respald_alta) |  |
| 001825874-1 | 87 | HGARM | enfermero profesional |  | sin_codigo | si | documento | DI/308/HGARM/2026 (doc_respald_alta) |  |
| 001825849-1 | 37 | HGARM | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4767/MSGC/2026 (doc_respald_alta) |  |
| 001581258-3 | 37 | HGARM | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4841/MSGC/2026 (doc_respald_alta) |  |
| 001645301-5 | 37 | HGARM | medico de planta |  | sin_codigo | si | documento | RESOL/4835/MSGC./2026 (doc_respald_alta) |  |
| 001083863-1 | 83 | HGARM | auxiliar de mesa de ayuda al ciudadano |  | sin_codigo |  | documento | DIS/9999/GCABA/2009 (doc_respald_alta) |  |
| 001559496-3 | 37 | HGADS | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4768/MSGC/2026 (doc_respald_alta) |  |
| 001754654-3 | 24 | HGADS | jefe de residentes |  | sin_codigo |  | documento | RESOL/4794/MSGC/2026 (doc_respald_alta) |  |
| 001818785-2 | 23 | HGAVS | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4820/MSGC/2026 (doc_respald_alta) |  |
| 000456773-3 | 37 | HGAVS | medico de planta |  | sin_codigo | si | documento | RESOL/4726/MSGC/2026 (doc_respald_alta) |  |
| 001825878-1 | 87 | HGAZ | licenciado en enfermeria |  | sin_codigo | si | documento | DI/129/HGAZ/2026 (doc_respald_alta) |  |
| 001708597-2 | 87 | HGAZ | licenciado en enfermeria |  | sin_codigo | si | documento | DI/127/HGAZ/2026 (doc_respald_alta) |  |
| 001790034-2 | 87 | HGAZ | enfermero profesional |  | sin_codigo | si | documento | DI/121/HGAZ/2026 (doc_respald_alta) |  |
| 001789555-2 | 87 | HGAZ | enfermero profesional |  | sin_codigo | si | documento | DI/125/HGAZ/2026 (doc_respald_alta) |  |
| 001479495-6 | 37 | HGAP | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4575/MSGC/2026 (doc_respald_alta) |  |
| 001825224-1 | 37 | HGAP | profesional guardia medico |  | sin_codigo | si | documento | RESOL/4576/MSGC/2026 (doc_respald_alta) |  |
| 001825569-1 | 37 | HGAP | farmaceutico de planta |  | sin_codigo | si | documento | RESOL/4641/MSGC/2026 (doc_respald_alta) |  |
| 001021352-3 | 37 | HBR | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/3480/MSGC./2026 (doc_respald_alta) |  |
| 001650985-2 | 37 | HRRMF | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4604/MSGC/2026 (doc_respald_alta) |  |
| 001825378-1 | 37 | HRRMF | medico de planta |  | sin_codigo | si | documento | RESOL/4846/MSGC/2026 (doc_respald_alta) |  |
| 001590298-1 | 83 | HRRMF | auxiliar administrativo |  | sin_codigo |  | documento | RES/1868/MMGC/2015 (doc_respald_alta) |  |
| 001733767-3 | 37 | HBU | medico de planta |  | sin_codigo | si | documento | RESOL/4833/MSGC/2026 (doc_respald_alta) |  |
| 001069453-6 | 37 | HOI | jefe unidad (05) |  | sin_codigo | si | documento | RESFC/321/MHGC/2018 (doc_respald_alta) |  |
| 001754958-2 | 37 | HRR | medico de planta |  | sin_codigo | si | documento | RESOL/4785/MSGC/2026 (doc_respald_alta) |  |
| 001645536-5 | 37 | IRPS | profesional guardia medico |  | sin_codigo | si | documento | RESOL/4808/MSGC/2026 (doc_respald_alta) |  |
| 001451755-3 | 37 | IRPS | psicologo de planta |  | sin_codigo | si | documento | RESOL/4669/MSGC/2026 (doc_respald_alta) |  |
| 001709102-4 | 37 | HOPL | especialista en la guardia medico |  | sin_codigo | si | documento | RESOL/4421/MSGC/2026 (doc_respald_alta) |  |
| 001129889-3 | 37 | HSL | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4837/MSGC/2026 (doc_respald_alta) |  |
| 001696064-1 | 24 | DGDIYDP | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4793/MSGC/2026 (doc_respald_alta) |  |
| 001753544-3 | 24 | DGSISAN | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4794/MSGC/2026 (doc_respald_alta) |  |
| 001119932-4 | 37 | SSAPAC | jefe division (04) |  | sin_codigo | si | documento | RESOL/4899/MSGC./2026 (doc_respald_alta) |  |
| 001082490-3 | 37 | SSAPAC | medico de planta |  | sin_codigo | si | documento | RESOL/4664/MSGC/2026 (doc_respald_alta) |  |

## (b) Solo cerradas el mismo dia

| id_sial_rol | carrera | efector | puesto | c�digo de cargo | origen | incidencia | justifica | documento | concurso abierto |
|---|---|---|---|---|---|---|---|---|---|

## (c) Con historial cerrado con fecha real

| id_sial_rol | carrera | efector | puesto | c�digo de cargo | origen | incidencia | justifica | documento | concurso abierto |
|---|---|---|---|---|---|---|---|---|---|
| 001754710-2 | 24 | HNBM | jefe de residentes |  | sin_codigo |  | documento | RESOL/4709/MSGC/2026 (doc_respald_alta) |  |
| 001711842-7 | 24 | HGNRG | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4709/MSGC/2026 (doc_respald_alta) |  |
| 001809764-2 | 24 | HGNPE | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001028737-2 | 85 | HMIRS | licenciado en produccion de bioimagenes | TEC-02757 | ultima_actividad |  | documento | DIS/8888/GCABA/2010 (doc_respald_alta) |  |
| 000115179-3 | 37 | HIFJM | jefe seccion (06) |  | sin_codigo | si | documento | RESOL/4679/MSGC/2026 (doc_respald_alta) |  |
| 001080108-4 | 37 | HIFJM | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4679/MSGC/2026 (doc_respald_alta) |  |
| 001077347-3 | 37 | HIFJM | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4609/MSGC/2026 (doc_respald_alta) |  |
| 001822604-1 | 24 | HMOMC | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001717825-7 | 24 | HGAT | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4709/MSGC/2026 (doc_respald_alta) |  |
| 001825077-1 | 24 | HGATA | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001824877-1 | 24 | HGATA | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001825076-1 | 24 | HGATA | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001474365-3 | 37 | HMOMC | jefe seccion (06) |  | sin_codigo | si | documento | RESOL/4596/MSGC/2026 (doc_respald_alta) |  |
| 001824389-1 | 24 | HGACA | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001809725-2 | 24 | HGACD | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001022726-4 | 37 | HGACD | jefe division (04) |  | sin_codigo | si | documento | RESOL/4642/MSGC/2026 (doc_respald_alta) |  |
| 001028779-4 | 37 | HNJTB | jefe unidad (05) | CPH-J-POF-01754 | ultima_actividad |  | documento | DIS/62/HNJTB/2017 (doc_respald_alta) |  |
| 001736020-4 | 24 | HGAPP | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4709/MSGC/2026 (doc_respald_alta) |  |
| 001824878-1 | 24 | HGAPP | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001078140-4 | 37 | HGAPP | jefe departamento (02) |  | sin_codigo | si | documento | RESOL/2610/MSGC/2025 (doc_respald_alta) |  |
| 001826068-1 | 24 | HGARM | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4736/MSGC/2026 (doc_respald_alta) |  |
| 001572337-3 | 37 | HGADS | jefe unidad (05) |  | sin_codigo | si | documento | RESOL/4501/MSGC/2026 (doc_respald_alta) |  |
| 001824883-1 | 24 | HBR | 1er. ano basica |  | sin_codigo |  | documento | RESOL/4594/MSGC/2026 (doc_respald_alta) |  |
| 001562063-12 | 07 | MSGC | profesor hora-catedra (transitorio) e.t.para la salud |  | sin_codigo |  | documento | EX/49582941/DGDIYDP/2025 (doc_respald_alta) |  |
| 001088951-4 | 07 | MSGC | profesor hora-catedra (transitorio) e.t.para la salud |  | sin_codigo |  | documento | EX/40419527/DGDIYDP/2026 (doc_respald_alta) |  |
| 001447878-4 | 07 | MSGC | profesor hora-catedra (transitorio) e.t.para la salud |  | sin_codigo |  | documento | EX/40419527/DGDIYDP/2026 (doc_respald_alta) |  |
| 001112556-20 | 07 | MSGC | profesor hora-catedra (transitorio) e.t.para la salud |  | sin_codigo |  | documento | EX/46873635/DGDIYDP/2026 (doc_respald_alta) |  |
| 001703956-13 | 07 | MSGC | profesor hora-catedra (transitorio) e.t.para la salud |  | sin_codigo |  | documento | EX/40278474/DGDIYDP/2026 (doc_respald_alta) |  |
| 001826429-1 | 07 | MSGC | profesor hora-catedra (transitorio) e.t.para la salud |  | sin_codigo |  | documento | EX/46873635/DGDIYDP/2026 (doc_respald_alta) |  |
| 001778210-3 | 24 | SSAPAC | instructor (con otro cargo) / instructor (sin otro cargo) |  | sin_codigo |  | documento | RESOL/4709/MSGC/2026 (doc_respald_alta) |  |
